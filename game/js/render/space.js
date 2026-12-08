// Everything far away: the real-size Earth in the year of the Great Freeze, its air, the Sun, the Moon and the
// stars. Distances in this scene are kilometres (the ships live in a second scene, in metres, drawn on top).
import * as THREE from 'three';
import { LANDMASK } from '../data/landmask.js';
import { R_EARTH, R_MOON } from '../physics/earth.js';
import { glowTexture, rand } from './build.js';

export const KM = 1e-3;
const _qi = new THREE.Quaternion();
const _d = new THREE.Vector3();
const RE = R_EARTH * KM;

function landTexture() {
  const { w, h, b64 } = LANDMASK, bin = atob(b64), src = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) src[i] = (bin.charCodeAt(i >> 3) >> (i & 7)) & 1 ? 255 : 0;
  // soften once so coastlines can be re-drawn sharp, with detail, in the shader
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) { const yy = Math.min(h - 1, Math.max(0, y + dy)); for (let dx = -1; dx <= 1; dx++) s += src[yy * w + (x + dx + w) % w]; }
    out[y * w + x] = s / 9;
  }
  const t = new THREE.DataTexture(out, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const NOISE = `
const mat3 FBM_ROT = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
float hash(vec3 p){ p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ p = FBM_ROT * p + 1.3; float a = 0.5, s = 0.0; for (int i = 0; i < OCT; i++){ s += a * vnoise(p); p = FBM_ROT * p * 2.03 + vec3(1.7, -2.1, 0.9); a *= 0.5; } return s; }
`;

const EARTH_VERT = `
varying vec3 vObj; varying vec3 vWorld;
void main(){ vObj = normalize(position); vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const EARTH_FRAG = `
precision highp float;
uniform sampler2D uLand; uniform vec3 uSun; uniform vec3 uSunObj; uniform vec3 uCenter; uniform float uTime; uniform float uIce; uniform float uLights;
varying vec3 vObj; varying vec3 vWorld;
${NOISE}
float cloudAt(vec3 p, float n2, float n3){
  vec3 cp = p * 3.2 + vec3(uTime * 0.0016, 0.0, uTime * 0.0011);
  float cw = fbm(cp + 1.7 * vec3(fbm(cp * 1.9), fbm(cp * 1.9 + 4.0), 0.0));
  float fine = fbm(p * 95.0 + vec3(uTime * 0.004, 0.0, 0.0));
  return smoothstep(0.50, 0.74, cw + (n2 - 0.5) * 0.25 + (fine - 0.5) * 0.12) * (0.75 + 0.25 * n3);
}
void main(){
  vec3 p = normalize(vObj);
  vec3 N = normalize(vWorld - uCenter);
  vec3 V = normalize(cameraPosition - vWorld);
  float lat = asin(clamp(p.y, -1.0, 1.0));
  float lon = atan(-p.z, p.x);
  vec2 uv = vec2(lon / 6.2831853 + 0.5, 0.5 - lat / 3.14159265);
  float n1 = fbm(p * 9.0), n2 = fbm(p * 60.0 + 3.0), n3 = fbm(p * 240.0 - 7.0);
  float landS = texture2D(uLand, uv).r;
  float land = smoothstep(0.46, 0.54, landS + (n2 - 0.5) * 0.22 + (n3 - 0.5) * 0.10);
  // the Great Freeze: sea ice and snow from the poles down to a ragged edge
  float edge = uIce + (n1 - 0.5) * 0.36 + (n2 - 0.5) * 0.08;
  float alat = abs(lat);
  float ice = smoothstep(edge - 0.012, edge + 0.03, alat);
  float frost = smoothstep(edge - 0.30, edge + 0.02, alat);
  // sea
  vec3 sea = mix(vec3(0.010, 0.050, 0.120), vec3(0.020, 0.105, 0.180), n1);
  sea = mix(sea, vec3(0.05, 0.19, 0.24), smoothstep(0.30, 0.46, landS) * 0.6);
  float crack = smoothstep(0.47, 0.5, abs(fbm(p * 130.0) - 0.5) * 2.0 + 0.44) ;
  float lead = smoothstep(0.035, 0.0, abs(fbm(p * 34.0 + 2.0) - 0.5)) * 0.8 + smoothstep(0.02, 0.0, abs(fbm(p * 150.0) - 0.5)) * 0.5;
  float pond = smoothstep(0.66, 0.72, fbm(p * 16.0 + 6.0));
  vec3 pack = mix(vec3(0.34, 0.44, 0.54), vec3(0.66, 0.72, 0.78), n1 * 0.6 + n3 * 0.4) * (0.9 + 0.1 * crack);
  pack = mix(pack, vec3(0.03, 0.09, 0.15), clamp(lead + pond, 0.0, 1.0) * 0.85);
  float floes = smoothstep(0.52, 0.62, n2 + (frost - 0.6) * 0.5) * frost * (1.0 - ice);
  sea = mix(sea, pack, max(ice, floes * 0.8));
  // land: tundra and rock, snow thickening toward the ice
  vec3 ground = mix(vec3(0.20, 0.17, 0.12), vec3(0.30, 0.29, 0.24), n2);
  ground = mix(ground, vec3(0.13, 0.16, 0.10), smoothstep(0.55, 0.75, n1) * (1.0 - frost));
  ground = mix(ground, vec3(0.42, 0.36, 0.26), smoothstep(0.5, 0.7, fbm(p * 5.0 + 9.0)) * smoothstep(0.55, 0.2, alat) * 0.7);
  float snow = clamp(frost * 1.25 + (n3 - 0.5) * 0.5 + ice, 0.0, 1.0);
  vec3 snowc = mix(vec3(0.50, 0.55, 0.62), vec3(0.74, 0.77, 0.82), n2 * 0.5 + n1 * 0.5);
  ground = mix(ground, snowc, smoothstep(0.35, 0.75, snow));
  // close-up detail: from a low orbit a screen pixel is a few hundred metres of ground
  // each layer of detail fades out before it gets smaller than a screen pixel, so the far ground does not sparkle
  float px = length(fwidth(p));
  float f4 = smoothstep(0.45, 0.12, px * 1100.0), f5 = smoothstep(0.45, 0.12, px * 5200.0), fr = smoothstep(0.45, 0.12, px * 420.0);
  float n4 = mix(0.5, fbm(p * 1100.0 + 13.0), f4), n5 = mix(0.5, vnoise(p * 5200.0), f5);
  float ridge = mix(0.5, 1.0 - abs(fbm(p * 420.0 + 21.0) - 0.5) * 2.0, fr);
  ground *= 0.80 + 0.30 * n4 + 0.10 * n5;
  ground = mix(ground, ground * 0.62, smoothstep(0.80, 0.97, ridge) * 0.7);
  pack *= 0.90 + 0.14 * n4 + 0.06 * n5;
  sea = mix(sea, pack, max(ice, floes * 0.8) * 0.0 + 0.0);
  vec3 albedo = mix(sea * (1.0 - 0.0), ground, land);
  albedo = mix(albedo, albedo * (0.9 + 0.2 * n4), max(ice, floes));
  // relief: the land and the pack ice catch the light on their sunward slopes
  float f3 = smoothstep(0.45, 0.12, px * 240.0), f2 = smoothstep(0.45, 0.12, px * 60.0);
  float height = (n2 * 0.55 * f2 + n3 * 0.25 * f3 + ridge * 0.30 + n4 * 0.08) * max(land, ice * 0.35);
  vec3 dpx = dFdx(vWorld), dpy = dFdy(vWorld);
  float hx = dFdx(height), hy = dFdy(height);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 Nb = normalize(N - 7.0 * sign(det) * (hx * r1 + hy * r2) / max(abs(det), 1e-9));
  Nb = normalize(mix(N, Nb, 0.75));
  float water = (1.0 - land) * (1.0 - max(ice, floes));
  // cloud
  float cloud = cloudAt(p, n2, n3);
  // the same cloud a little way toward the Sun: its shadow on the ground, and the lit side of the cloud tops
  float cloudSun = cloudAt(normalize(p + uSunObj * 0.0035), n2, n3);
  // light
  float ndl = dot(N, uSun);
  float day = smoothstep(-0.10, 0.22, ndl);
  float diff = max(dot(Nb, uSun), 0.0) * (1.0 - 0.55 * cloudSun * (1.0 - cloud));
  vec3 H = normalize(uSun + V);
  float spec = pow(max(dot(N, H), 0.0), 90.0) * water * (1.0 - cloud) * 1.6 + pow(max(dot(N, H), 0.0), 18.0) * max(ice, land * snow) * 0.10;
  vec3 col = albedo * (diff * 1.0 + 0.012) + vec3(1.0, 0.93, 0.80) * spec * day;
  vec3 cloudc = vec3(0.90, 0.92, 0.96) * (max(ndl, 0.0) * (0.72 + 0.5 * clamp((cloud - cloudSun) * 2.5, -0.5, 0.56)) + 0.02);
  col = mix(col, cloudc, cloud * 0.32);
  // twilight band
  float tw = smoothstep(-0.12, 0.05, ndl) * smoothstep(0.30, 0.02, ndl);
  col += vec3(0.55, 0.22, 0.08) * tw * 0.10 * (0.4 + cloud);
  // the last city lights, on the night side, where the ice has not come
  float cityMask = smoothstep(0.60, 0.78, fbm(p * 22.0 + 11.0)) * step(0.80, vnoise(p * 700.0)) * (0.5 + 0.5 * vnoise(p * 2600.0));
  col += vec3(1.0, 0.72, 0.36) * cityMask * land * (1.0 - smoothstep(0.2, 0.6, snow)) * (1.0 - day) * (1.0 - cloud * 0.8) * 1.6 * uLights;
  // air: blue toward the edge of the disc
  float rim = 1.0 - max(dot(N, V), 0.0);
  float haze = pow(rim, 3.0);
  vec3 air = mix(vec3(0.20, 0.42, 0.95), vec3(0.55, 0.75, 1.0), haze);
  col = mix(col, air * (day * 1.1 + tw * 0.25), clamp(haze * 0.85 + 0.06 * day, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const CLOUD_FRAG = `
precision highp float;
uniform vec3 uSun; uniform vec3 uCenter; uniform float uRe; uniform float uRIn; uniform float uROut; uniform float uTime; uniform float uIce;
varying vec3 vObj; varying vec3 vWorld;
${NOISE}
vec2 raySph(vec3 ro, vec3 rd, float r){
  float b = dot(ro, rd), c = dot(ro, ro) - r * r, d = b * b - c;
  if (d < 0.0) return vec2(1e9, -1e9);
  d = sqrt(d); return vec2(-b - d, -b + d);
}
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main(){
  vec3 ro = cameraPosition - uCenter, rd = normalize(vWorld - cameraPosition);
  vec2 tOut = raySph(ro, rd, uROut);
  if (tOut.y <= 0.0) discard;
  vec2 tIn = raySph(ro, rd, uRIn);
  vec2 tPl = raySph(ro, rd, uRe);
  float t0 = max(0.0, tOut.x), t1 = tOut.y;
  if (tPl.x > 0.0) t1 = min(t1, tPl.x);
  if (tIn.x > 0.0 && length(ro) > uROut) t1 = min(t1, tIn.x);
  if (t1 <= t0) discard;
  const int STEPS = 7;
  float dt = (t1 - t0) / float(STEPS);
  float jitter = ign(gl_FragCoord.xy);
  float cosT = dot(rd, uSun);
  float phase = 0.08 * (1.0 - 0.68 * 0.68) / pow(max(0.05, 1.0 + 0.68 * 0.68 - 1.36 * cosT), 1.5);
  float trans = 1.0; vec3 accum = vec3(0.0);
  float storm = clamp((0.75 - uIce) * 0.25, 0.0, 0.10);
  for (int i = 0; i < STEPS; i++){
    float t = t0 + (float(i) + jitter) * dt;
    vec3 p = ro + rd * t;
    float r = length(p), h = clamp((r - uRIn) / (uROut - uRIn), 0.0, 1.0);
    vec3 d = p / r;
    vec3 cp = d * 3.4 + vec3(uTime * 0.0016, 0.0, uTime * 0.0011);
    float cw = fbm(cp + 1.5 * vec3(fbm(cp * 1.9), fbm(cp * 1.9 + 4.0), 0.0));
    float hp = smoothstep(0.0, 0.25, h) * (1.0 - smoothstep(0.55, 1.0, h));
    float dens = smoothstep(0.50 - storm, 0.74 - storm * 0.4, cw) * hp * 1.25;
    if (dens > 0.004){
      float cSun = fbm(cp + uSun * 0.06);
      float sh = exp(-max(0.0, cSun - 0.44) * 3.2);
      float ndl = dot(d, uSun);
      float day = smoothstep(-0.12, 0.14, ndl);
      float tw = smoothstep(-0.14, 0.04, ndl) * smoothstep(0.24, 0.02, ndl);
      vec3 sunC = mix(vec3(0.95, 0.97, 1.0), vec3(1.15, 0.62, 0.34), tw);
      vec3 col = sunC * day * (0.45 + 1.2 * sh + 1.8 * phase * sh) + vec3(0.02, 0.035, 0.06) * (0.4 + 0.6 * day);
      float sa = 1.0 - exp(-dens * dt * 0.095);
      accum += trans * col * sa;
      trans *= (1.0 - sa);
      if (trans < 0.03) break;
    }
  }
  float a = 1.0 - trans;
  if (a < 0.004) discard;
  gl_FragColor = vec4(accum, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const AIR_VERT = `
varying vec3 vWorld;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const AIR_FRAG = `
precision highp float;
uniform vec3 uSun; uniform vec3 uCenter; uniform float uRe; uniform float uRa;
varying vec3 vWorld;
void main(){
  // how close the line of sight passes to the ground, as a share of the air's depth
  vec3 ro = cameraPosition - uCenter, rd = normalize(vWorld - cameraPosition);
  float b = dot(ro, rd), c = dot(ro, ro);
  float near = sqrt(max(c - b * b, 0.0));
  float h = clamp((near - uRe) / (uRa - uRe), 0.0, 1.0);
  float hit = step(near, uRe - 3.0) * step(b, 0.0);
  float dens = exp(-h * 4.5) * (1.0 - hit) * smoothstep(1.0, 0.75, h);
  vec3 pc = ro + rd * (-b);
  float sun = dot(normalize(pc), uSun);
  float lit = smoothstep(-0.25, 0.12, sun);
  vec3 col = mix(vec3(0.25, 0.50, 1.0), vec3(0.65, 0.85, 1.0), exp(-h * 9.0));
  col = mix(vec3(1.0, 0.42, 0.14), col, smoothstep(-0.18, 0.18, sun));
  gl_FragColor = vec4(col * dens * lit * 1.5, 1.0);
}`;

const MOON_FRAG = `
precision highp float;
uniform vec3 uSun; uniform vec3 uCenter; varying vec3 vObj; varying vec3 vWorld;
${NOISE}
vec3 hash3(vec3 p){ return vec3(hash(p), hash(p + 17.3), hash(p + 41.7)); }
// craters at one size: returns (height, rim light) and pushes the normal toward or away from each bowl
vec2 craters(vec3 p, float s, inout vec3 bend){
  vec3 q = p * s, c = floor(q); vec2 o = vec2(0.0);
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) for (int k = -1; k <= 1; k++){
    vec3 cell = c + vec3(float(i), float(j), float(k)); vec3 h = hash3(cell);
    if (h.x < 0.45) continue;
    vec3 ctr = cell + 0.25 + 0.5 * h; float rad = 0.16 + 0.26 * h.y; vec3 d = q - ctr; float t = length(d) / rad;
    if (t > 1.5) continue;
    float bowl = smoothstep(1.0, 0.25, t), rim = smoothstep(0.75, 1.0, t) * smoothstep(1.5, 1.0, t);
    o += vec2(rim * 0.5 - bowl, rim);
    bend += normalize(d + 1e-5) * (bowl * smoothstep(0.2, 0.9, t) * 1.3 - rim * 0.9) / s * 9.0;
  }
  return o;
}
void main(){
  vec3 p = normalize(vObj); vec3 N = normalize(vWorld - uCenter);
  float px = length(fwidth(p));                              // how much Moon one pixel covers
  float mare = smoothstep(0.45, 0.62, fbm(p * 2.2 + 5.0));
  vec3 bend = vec3(0.0); vec2 cr = vec2(0.0);
  cr += craters(p, 7.0, bend) * 1.0;
  cr += craters(p + 3.1, 19.0, bend) * 0.7 * smoothstep(0.05, 0.012, px);
  cr += craters(p + 7.7, 61.0, bend) * 0.5 * smoothstep(0.016, 0.004, px);
  cr += craters(p + 1.3, 190.0, bend) * 0.35 * smoothstep(0.005, 0.0012, px);
  float dust = fbm(p * 40.0) * 0.6 + fbm(p * 300.0) * 0.4 * smoothstep(0.004, 0.001, px);
  vec3 a = mix(vec3(0.46, 0.45, 0.43), vec3(0.19, 0.19, 0.20), mare) * (0.72 + 0.4 * dust) * (1.0 + 0.22 * cr.y - 0.10 * max(-cr.x, 0.0));
  vec3 Nb = normalize(N + (bend - N * dot(bend, N)) * 0.9);
  float lit = max(dot(Nb, uSun), 0.0) * smoothstep(-0.02, 0.06, dot(N, uSun));
  gl_FragColor = vec4(a * lit * 1.45 + a * 0.004, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// The Interloper: a dark world with no sun of its own. Almost black, a thin cold crescent, a faint dull glow of its own heat.
const DARK_FRAG = `
precision highp float;
uniform vec3 uSun; uniform vec3 uCenter; varying vec3 vObj; varying vec3 vWorld;
${NOISE}
void main(){
  vec3 p = normalize(vObj); vec3 N = normalize(vWorld - uCenter); vec3 V = normalize(cameraPosition - vWorld);
  float bands = fbm(vec3(p.x * 1.5, p.y * 9.0, p.z * 1.5) + 3.0);
  vec3 a = mix(vec3(0.05, 0.06, 0.09), vec3(0.11, 0.09, 0.10), bands);
  float lit = max(dot(N, uSun), 0.0);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 c = a * lit * 1.1 + vec3(0.10, 0.03, 0.02) * (0.25 + 0.75 * bands) * 0.10 + vec3(0.10, 0.16, 0.22) * rim * (0.05 + 0.6 * lit);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Space {
  constructor(quality = 'high') {
    const oct = quality === 'low' ? 3 : 5;
    this.scene = new THREE.Scene();
    this.uSun = new THREE.Vector3(1, 0, 0);
    this.uCenter = new THREE.Vector3();
    const seg = quality === 'low' ? 96 : 256;
    this.earthMat = new THREE.ShaderMaterial({ vertexShader: EARTH_VERT, fragmentShader: EARTH_FRAG, defines: { OCT: oct },
      uniforms: { uLand: { value: landTexture() }, uSun: { value: this.uSun }, uSunObj: { value: (this.uSunObj = new THREE.Vector3(1, 0, 0)) }, uCenter: { value: this.uCenter }, uTime: { value: 0 },
        uIce: { value: 0.62 }, uLights: { value: 1 } } });
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(RE, seg, seg / 2), this.earthMat);
    this.earth.frustumCulled = false;
    this.scene.add(this.earth);
    const RA = RE + 110;
    if (quality !== 'low') {
      const RCIn = RE + 6, RCOut = RE + 26;
      this.cloudMat = new THREE.ShaderMaterial({ vertexShader: EARTH_VERT, fragmentShader: CLOUD_FRAG,
        defines: { OCT: 4 },
        uniforms: { uSun: { value: this.uSun }, uCenter: { value: this.uCenter }, uRe: { value: RE }, uRIn: { value: RCIn }, uROut: { value: RCOut }, uTime: { value: 0 }, uIce: { value: 0.62 } },
        transparent: true, depthWrite: false, side: THREE.FrontSide });
      this.clouds = new THREE.Mesh(new THREE.SphereGeometry(RCOut, 96, 48), this.cloudMat);
      this.clouds.frustumCulled = false;
      this.scene.add(this.clouds);
    }
    this.air = new THREE.Mesh(new THREE.SphereGeometry(RA, seg, seg / 2), new THREE.ShaderMaterial({ vertexShader: AIR_VERT, fragmentShader: AIR_FRAG,
      uniforms: { uSun: { value: this.uSun }, uCenter: { value: this.uCenter }, uRe: { value: RE }, uRa: { value: RA } },
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.BackSide }));
    this.air.frustumCulled = false;
    this.scene.add(this.air);
    // the Moon
    this.uMoonC = new THREE.Vector3();
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(R_MOON * KM, 192, 96), new THREE.ShaderMaterial({ vertexShader: EARTH_VERT, fragmentShader: MOON_FRAG,
      defines: { OCT: 4 }, uniforms: { uSun: { value: this.uSun }, uCenter: { value: this.uMoonC } } }));
    this.scene.add(this.moon);
    // the Interloper, drawn only in the missions where it is in the sky; size is its width in radians
    this.interloper = 0; this.darkDir = [0, 0, 1]; this.uDarkC = new THREE.Vector3();
    this.dark = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({ vertexShader: EARTH_VERT, fragmentShader: DARK_FRAG,
      defines: { OCT: 4 }, uniforms: { uSun: { value: this.uSun }, uCenter: { value: this.uDarkC } } }));
    this.dark.visible = false; this.scene.add(this.dark);
    // stars: a shell of points that travels with the camera
    const n = quality === 'low' ? 2500 : 7000, r = rand(77), pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const gal = new THREE.Vector3(0.45, 0.35, 0.82).normalize(), tmp = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      // two thirds of the stars gather toward a band, the Milky Way
      do { tmp.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); } while (tmp.lengthSq() > 1 || tmp.lengthSq() < 0.01);
      tmp.normalize();
      if (i % 3) { const d = tmp.dot(gal); tmp.addScaledVector(gal, -d * (0.55 + 0.4 * r())).normalize(); }
      pos.set([tmp.x, tmp.y, tmp.z], i * 3);
      const m = Math.pow(r(), 5) * 1.4 + 0.10, tint = r();
      col.set([m * (0.8 + 0.2 * tint), m * 0.9, m * (1.0 - 0.25 * tint)], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: quality === 'low' ? 1.6 : 2.0, sizeAttenuation: false, vertexColors: true,
      depthWrite: false, depthTest: true, transparent: true, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.stars.scale.setScalar(4e6);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -10;
    this.scene.add(this.stars);
    // the Sun
    const glow = glowTexture(0, 3.2);
    this.sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: new THREE.Color(1, 0.96, 0.88).multiplyScalar(6), blending: THREE.AdditiveBlending,
      depthWrite: false, transparent: true, toneMapped: false }));
    this.scene.add(this.sun);
    // a wide soft streak through the Sun, like a camera lens
    const sc = document.createElement('canvas'); sc.width = 512; sc.height = 32; const sg2 = sc.getContext('2d');
    const gr = sg2.createLinearGradient(0, 0, 512, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    sg2.fillStyle = gr; sg2.fillRect(0, 0, 512, 32);
    const gv = sg2.createLinearGradient(0, 0, 0, 32); gv.addColorStop(0, 'rgba(0,0,0,1)'); gv.addColorStop(0.5, 'rgba(0,0,0,0)'); gv.addColorStop(1, 'rgba(0,0,0,1)');
    sg2.fillStyle = gv; sg2.fillRect(0, 0, 512, 32);
    this.streak = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(sc), color: new THREE.Color(0.7, 0.85, 1.0).multiplyScalar(1.2), blending: THREE.AdditiveBlending,
      depthWrite: false, transparent: true, toneMapped: false }));
    this.scene.add(this.streak);
    this.camera = new THREE.PerspectiveCamera(55, 1, 20, 1e7);
  }

  /**
   * @param {number[]} eye camera position, geocentric metres (game frame)
   * @param {THREE.Quaternion} quat camera orientation
   * @param {number[]} earthQ Earth orientation quaternion [x, y, z, w]
   * @param {number[]} sun, moon geocentric metres
   */
  update(eye, quat, fov, aspect, earthQ, sun, moon, time) {
    const c = this.camera;
    c.position.set(eye[0] * KM, eye[1] * KM, eye[2] * KM);
    c.quaternion.copy(quat);
    if (c.fov !== fov || c.aspect !== aspect) { c.fov = fov; c.aspect = aspect; c.updateProjectionMatrix(); }
    const altE = Math.hypot(eye[0], eye[1], eye[2]) * KM - RE;
    const alt = Math.max(0.05, Math.min(altE, Math.hypot(eye[0] - moon[0], eye[1] - moon[1], eye[2] - moon[2]) * KM - R_MOON * KM));
    const near = Math.max(1, alt * 0.3);
    if (Math.abs(c.near - near) / near > 0.2) { c.near = near; c.updateProjectionMatrix(); }
    this.earth.quaternion.set(earthQ[0], earthQ[1], earthQ[2], earthQ[3]);
    const sl = Math.hypot(sun[0], sun[1], sun[2]);
    this.uSun.set(sun[0] / sl, sun[1] / sl, sun[2] / sl);
    this.earthMat.uniforms.uTime.value = time;
    if (this.cloudMat) {
      this.cloudMat.uniforms.uTime.value = time;
      this.cloudMat.uniforms.uIce.value = this.earthMat.uniforms.uIce.value;
    }
    this.uSunObj.copy(this.uSun).applyQuaternion(_qi.copy(this.earth.quaternion).invert());
    this.moon.position.set(moon[0] * KM, moon[1] * KM, moon[2] * KM);
    this.uMoonC.copy(this.moon.position);
    this.dark.visible = this.interloper > 0;
    if (this.dark.visible) {
      const dd = this.darkDir; _d.set(dd[0], dd[1], dd[2]);
      this.dark.position.copy(c.position).addScaledVector(_d, 2e6);
      this.dark.scale.setScalar(this.interloper * 1e6);
      this.uDarkC.copy(this.dark.position);
    }
    this.stars.position.copy(c.position);
    this.sun.position.copy(c.position).addScaledVector(this.uSun, 3e6);
    this.sun.scale.setScalar(3e6 * 0.16);
    this.streak.position.copy(this.sun.position); this.streak.scale.set(3e6 * 1.5, 3e6 * 0.02, 1);
  }
}
