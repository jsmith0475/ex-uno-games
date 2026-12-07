// Model-making tools: every ship and station in the game is built in code from these, so the repository holds no
// model or picture files. A Builder gathers shapes per material and merges them into a few meshes.
import * as THREE from 'three';

// ------------------------------------------------------------------------------------------ small random source
export function rand(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------------------------------------ painted textures
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Hull plating: a colour map, a height map for the seams, and a light map (windows and small lamps).
 * @param {{base:string, vary:number, seam:string, lights:string|null, lightChance:number, grime:number, seed:number, rust?:boolean}} o
 */
export function platingTextures(o) {
  const S = 512, K = o.res || 2, r = rand(o.seed || 1);
  const col = canvas(S * K, S * K), bump = canvas(S * K, S * K), glow = canvas(S * K, S * K), rough = canvas(S * K, S * K);
  const c = col.getContext('2d'), b = bump.getContext('2d'), g = glow.getContext('2d'), q = rough.getContext('2d');
  for (const x of [c, b, g, q]) x.scale(K, K);
  q.fillStyle = '#c0c0c0'; q.fillRect(0, 0, S, S);
  const base = new THREE.Color(o.base);
  c.fillStyle = o.base; c.fillRect(0, 0, S, S);
  b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  // panels: a recursive split of the square
  const panels = [];
  (function split(x, y, w, h, d) {
    if (d <= 0 || (w < 30 && h < 30) || (d < 3 && r() < 0.16)) { panels.push([x, y, w, h]); return; }
    if (w > h) { const k = Math.round(w * (0.35 + r() * 0.3) / 8) * 8; split(x, y, k, h, d - 1); split(x + k, y, w - k, h, d - 1); }
    else { const k = Math.round(h * (0.35 + r() * 0.3) / 8) * 8; split(x, y, w, k, d - 1); split(x, y + k, w, h - k, d - 1); }
  })(0, 0, S, S, 7);
  for (const [x, y, w, h] of panels) {
    // every plate a slightly different grey, with a good share markedly darker or lighter: the quilted-armour read
    const v = (r() - 0.5) * o.vary * 2.6 + (r() < 0.3 ? (r() < 0.5 ? -0.05 - r() * 0.07 : 0.045 + r() * 0.06) : 0);
    const k = base.clone().offsetHSL(o.rust ? (r() - 0.5) * 0.04 : 0, o.rust ? (r() - 0.5) * 0.2 : 0, v);
    c.fillStyle = '#' + k.getHexString(); c.fillRect(x, y, w, h);
    // bump: the plate stands proud, its border cut in, with a bevel along the edge so the normal map carries real thickness
    const lift = 152 + Math.round((r() - 0.5) * 22);
    b.fillStyle = `rgb(${lift},${lift},${lift})`; b.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);
    b.strokeStyle = '#222222'; b.lineWidth = 2; b.strokeRect(x + 0.8, y + 0.8, w - 1.6, h - 1.6);
    b.fillStyle = '#e8e8e8'; b.fillRect(x + 1.8, y + 1.6, w - 3.6, 1.3); b.fillRect(x + 1.6, y + 1.8, 1.3, h - 3.6);
    b.fillStyle = '#383838'; b.fillRect(x + 1.8, y + h - 2.9, w - 3.6, 1.3); b.fillRect(x + w - 2.9, y + 1.8, 1.3, h - 3.6);
    // colour: a crisp recessed seam, a bright bevel on the sunward (top/left) edge, a shadow on the far edge
    c.strokeStyle = o.seam; c.globalAlpha = o.rust ? 0.95 : 0.72; c.lineWidth = 1.6; c.strokeRect(x + 0.8, y + 0.8, w - 1.6, h - 1.6); c.globalAlpha = 1;
    if (!o.rust) { c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(x + 1.8, y + 1.4, w - 3.6, 0.8); c.fillRect(x + 1.4, y + 1.8, 0.8, h - 3.6);
      c.fillStyle = 'rgba(0,0,0,0.26)'; c.fillRect(x + 1.8, y + h - 2.2, w - 3.6, 0.8); c.fillRect(x + w - 2.2, y + 1.8, 0.8, h - 3.6); }
    // each plate has its own finish, so the Sun slides across the hull unevenly
    const ro = Math.round(150 + r() * 90 - (r() < 0.1 ? 70 : 0));
    q.fillStyle = `rgb(${ro},${ro},${ro})`; q.fillRect(x, y, w, h);
    q.strokeStyle = '#f0f0f0'; q.lineWidth = 1.5; q.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
    // rivet rows and a sub-seam on the larger plates
    if (w > 36 && h > 22) {
      c.fillStyle = 'rgba(0,0,0,0.4)'; b.fillStyle = '#8a8a8a';
      for (let i = x + 5; i < x + w - 4; i += 6) { c.fillRect(i, y + 3.4, 1, 1); c.fillRect(i, y + h - 4.4, 1, 1); b.fillRect(i, y + 3.4, 1.2, 1.2); b.fillRect(i, y + h - 4.4, 1.2, 1.2); }
      if (r() < 0.6) { const kk = r() < 0.5; c.fillStyle = 'rgba(0,0,0,0.26)'; b.fillStyle = '#484848';
        if (kk) { const xx = x + w * (0.3 + r() * 0.4); c.fillRect(xx, y + 3, 0.8, h - 6); b.fillRect(xx, y + 3, 1.2, h - 6); }
        else { const yy = y + h * (0.3 + r() * 0.4); c.fillRect(x + 3, yy, w - 6, 0.8); b.fillRect(x + 3, yy, w - 6, 1.2); } }
    }
    // small fittings
    if (r() < 0.3) { c.fillStyle = 'rgba(0,0,0,0.3)'; const fw = 6 + r() * 14, fh = 3 + r() * 6; c.fillRect(x + 6 + r() * Math.max(1, w - fw - 12), y + 6 + r() * Math.max(1, h - fh - 12), fw, fh); }
    if (r() < 0.12) { b.fillStyle = '#bcbcbc'; b.fillRect(x + w * 0.3, y + h * 0.3, w * 0.4, h * 0.4); c.fillStyle = 'rgba(255,255,255,0.04)'; c.fillRect(x + w * 0.3, y + h * 0.3, w * 0.4, h * 0.4); }
    if (o.lights && r() < o.lightChance && w > 40) {
      // a row of windows
      const n = Math.floor((w - 16) / 10), yy = y + 8 + Math.floor(r() * Math.max(1, h - 20));
      for (let i = 0; i < n; i++) if (r() < 0.7) { g.fillStyle = o.lights; g.fillRect(x + 8 + i * 10, yy, 5, 3); c.fillStyle = '#0b0d10'; c.fillRect(x + 7 + i * 10, yy - 1, 7, 5); }
    }
  }
  // a few long painted bands, so big surfaces do not read as a grid
  if (!o.rust) for (let i = 0; i < 3; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},0.06)`; c.fillRect(0, r() * S, S, 10 + r() * 50); }
  // grime and streaks
  for (let i = 0; i < 260 * o.grime; i++) {
    const x = r() * S, y = r() * S, l = 10 + r() * 80;
    c.fillStyle = `rgba(${o.rust ? '40,18,8' : '10,12,16'},${0.03 + r() * 0.07})`;
    c.fillRect(x, y, 1 + r() * 3, l);
  }
  if (o.rust) for (let i = 0; i < 90; i++) {
    const x = r() * S, y = r() * S, rad = 6 + r() * 30, gr = c.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(${150 + r() * 60 | 0},${60 + r() * 40 | 0},20,${0.25 + r() * 0.3})`); gr.addColorStop(1, 'rgba(120,50,20,0)');
    c.fillStyle = gr; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // fine scratches in the finish
  for (let i = 0; i < 500; i++) { q.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '60,60,60'},0.12)`; q.fillRect(r() * S, r() * S, 4 + r() * 40, 0.5); }
  // battle wear: this is an end-of-Earth war with scarce resources, so hulls are scorched, pocked and streaked
  const wear = o.wear ?? Math.min(1.2, (o.grime ?? 0.5) * 0.85);
  if (wear > 0) {
    // long dark drip streaks, heavier and longer than the grime pass
    for (let i = 0; i < 70 * wear; i++) {
      const x = r() * S, y = r() * S, l = 40 + r() * 170, w = 1 + r() * 2.6, gr = c.createLinearGradient(x, y, x, y + l);
      gr.addColorStop(0, `rgba(${o.rust ? '28,13,6' : '6,8,10'},${0.1 + r() * 0.15})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = gr; c.fillRect(x, y, w, l);
    }
    // scorch blotches: charred, matte, uneven
    for (let i = 0; i < 16 * wear; i++) {
      const x = r() * S, y = r() * S, rad = 12 + r() * 56, gr = c.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(8,6,6,${0.45 + r() * 0.35})`); gr.addColorStop(0.55, `rgba(26,17,12,${0.28 + r() * 0.2})`); gr.addColorStop(1, 'rgba(22,15,11,0)');
      c.fillStyle = gr; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      const qr = q.createRadialGradient(x, y, 0, x, y, rad); qr.addColorStop(0, 'rgba(235,235,235,0.5)'); qr.addColorStop(1, 'rgba(235,235,235,0)');
      q.fillStyle = qr; q.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // blast pocks and micrometeor pits: a dark pit with a bright scraped rim
    for (let i = 0; i < 60 * wear; i++) {
      const x = r() * S, y = r() * S, rad = 1.2 + r() * 3.6;
      c.fillStyle = `rgba(0,0,0,${0.4 + r() * 0.3})`; c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill();
      c.fillStyle = 'rgba(208,212,218,0.22)'; c.beginPath(); c.arc(x - rad * 0.3, y - rad * 0.3, rad * 0.5, 0, 7); c.fill();
      b.fillStyle = '#585858'; b.beginPath(); b.arc(x, y, rad, 0, 7); b.fill();
    }
    // torn paint: bare-metal gouges, lighter than the base, with a dark lower edge
    for (let i = 0; i < 40 * wear; i++) {
      const x = r() * S, y = r() * S, w = 3 + r() * 16, h = 1 + r() * 3, a = (r() - 0.5) * 1.4;
      c.save(); c.translate(x, y); c.rotate(a);
      c.fillStyle = 'rgba(152,158,164,0.45)'; c.fillRect(-w / 2, -h / 2, w, h);
      c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(-w / 2, h / 2 - 0.6, w, 0.6);
      c.restore();
    }
  }
  return { map: tex(col), normalMap: tex(normalFromHeight(bump, K, o.bump ?? 1), true, false),
    roughnessMap: tex(rough, true, false), emissiveMap: o.lights ? tex(glow) : null };
}

/**
 * Turn a grey height canvas into a tangent-space normal map, so plate seams, rivets and pocks catch the light with
 * crisp directional highlights instead of the soft wash a bump map gives. `strength` scales the slope.
 */
function normalFromHeight(height, K, strength = 1) {
  const S = height.width, hc = height.getContext('2d'), src = hc.getImageData(0, 0, S, S).data;
  const out = canvas(S, S), oc = out.getContext('2d'), img = oc.createImageData(S, S), d = img.data;
  // (out matches the height canvas size S×S, which is already the padded S*K resolution)
  const at = (x, y) => src[((((y + S) % S) * S) + ((x + S) % S)) * 4] / 255;
  const sc = 2.2 * strength;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * sc, dy = (at(x, y - 1) - at(x, y + 1)) * sc;
    const l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    d[i] = (dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  oc.putImageData(img, 0, 0);
  return out;
}

/** A strip of lit windows (for rims and wheels): u runs round, v across. */
export function windowBand(colour = '#ffd9a0', seed = 3, rows = 3) {
  const W = 1024, H = 64, c = canvas(W, H), g = c.getContext('2d'), r = rand(seed);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  for (let row = 0; row < rows; row++) for (let x = 4; x < W - 6; x += 9) {
    if (r() < 0.72) { g.fillStyle = r() < 0.9 ? colour : '#bff'; g.globalAlpha = 0.5 + r() * 0.5; g.fillRect(x, 10 + row * (H - 20) / rows, 5, (H - 20) / rows - 6); }
  }
  g.globalAlpha = 1;
  return tex(c);
}

/** A soft round glow, white in the middle. */
export function glowTexture(inner = 0.0, power = 2) {
  const S = 128, c = canvas(S, S), g = c.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, S * inner * 0.5, S / 2, S / 2, S / 2);
  for (let i = 0; i <= 10; i++) { const u = i / 10, a = Math.pow(1 - u, power); gr.addColorStop(u, `rgba(255,255,255,${a})`); }
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  return tex(c, false);
}

// ------------------------------------------------------------------------------------------ materials
export function hullMaterial(o) {
  const t = platingTextures(o);
  const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(o.norm ?? 0.9, o.norm ?? 0.9),
    roughnessMap: t.roughnessMap,
    emissiveMap: t.emissiveMap, emissive: t.emissiveMap ? new THREE.Color(0xffffff) : new THREE.Color(0),
    emissiveIntensity: o.lightPower ?? 1.6, metalness: o.metal ?? 0.66, roughness: (o.rough ?? 0.46) * (o.rust ? 1.5 : 1.32) });
  // a hull is bare metal under paint, so let it catch the Sun and the Earthlight as crisp reflections
  m.envMapIntensity = o.envInt ?? (o.rust ? 0.8 : 1.0);
  return m;
}
export function glowMaterial(colour, power = 2) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power), toneMapped: false });
  return m;
}
export function plainMaterial(colour, o = {}) {
  return new THREE.MeshStandardMaterial({ color: colour, metalness: o.metal ?? 0.6, roughness: o.rough ?? 0.5,
    emissive: o.emissive ?? 0, emissiveIntensity: o.power ?? 1 });
}

// ------------------------------------------------------------------------------------------ the builder
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

export class Builder {
  constructor(uvScale = 40, crease = 0.72) { this.parts = new Map(); this.uvScale = uvScale; this.crease = crease; }

  /** Add any geometry under a material, placed at (x, y, z) with Euler rotation and scale. */
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, keepUV = false) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
    g.applyMatrix4(_m);
    creaseNormals(g, this.crease);
    if (!keepUV) boxUV(g, this.uvScale);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
    return this;
  }
  box(mat, w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz); }
  /** Cylinder along Z by default (ships run along Z). r1 is the +Z (stern) end; with rx = 0 the tube stands along Y and r1 is the top. */
  tube(mat, r1, r2, len, x = 0, y = 0, z = 0, seg = 12, rx = Math.PI / 2, ry = 0, rz = 0) {
    return this.add(mat, new THREE.CylinderGeometry(r1, r2, len, seg, 1), x, y, z, rx, ry, rz);
  }
  /** Ring with its hole along Z. */
  ring(mat, R, r, x = 0, y = 0, z = 0, seg = 40, tubeSeg = 10, keepUV = false, rx = 0) {
    return this.add(mat, new THREE.TorusGeometry(R, r, tubeSeg, seg), x, y, z, rx, 0, 0, 1, 1, 1, keepUV);
  }
  /**
   * A hull lofted through cross-sections along Z. Each section: { z, w, h, y = 0, cut = 0.35, x = 0 } is an
   * eight-sided profile, half-width w, half-height h, corners cut by `cut`.
   */
  loft(mat, sections, caps = true) {
    const rings = sections.map(s => profile(s));
    const pos = [];
    const n = rings[0].length;
    for (let i = 0; i < rings.length - 1; i++) {
      const A = rings[i], B = rings[i + 1];
      for (let k = 0; k < n; k++) {
        const a0 = A[k], a1 = A[(k + 1) % n], b0 = B[k], b1 = B[(k + 1) % n];
        pos.push(...a0, ...b1, ...b0, ...a0, ...a1, ...b1);
      }
    }
    if (caps) {
      const cap = (R, flip) => { const c = [0, 0, 0]; for (const p of R) { c[0] += p[0] / n; c[1] += p[1] / n; c[2] += p[2] / n; }
        for (let k = 0; k < n; k++) { const a = R[k], b = R[(k + 1) % n]; flip ? pos.push(...c, ...b, ...a) : pos.push(...c, ...a, ...b); } };
      cap(rings[0], true); cap(rings[rings.length - 1], false);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return this.add(mat, g);
  }

  /** Merge everything into one mesh per material. */
  build(name = '') {
    const group = new THREE.Group();
    group.name = name;
    for (const [mat, geos] of this.parts) {
      let n = 0;
      for (const g of geos) n += g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
      let o = 0;
      for (const g of geos) {
        pos.set(g.attributes.position.array, o * 3);
        nor.set(g.attributes.normal.array, o * 3);
        if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
        o += g.attributes.position.count;
        g.dispose();
      }
      const m = new THREE.BufferGeometry();
      m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      m.computeBoundingSphere();
      group.add(new THREE.Mesh(m, mat));
    }
    return group;
  }
}

function profile(s) {
  const { z, w, h, y = 0, x = 0, cut = 0.35, top = 1, bottom = 1 } = s;
  if (s.n) {
    // a rounded section: n points round a squared-off ellipse (round = 2 is an ellipse, higher is boxier)
    const e = 2 / (s.round || 3), out = [];
    for (let k = 0; k < s.n; k++) {
      const a = (k / s.n) * Math.PI * 2 - Math.PI / 2 + Math.PI / s.n, ca = Math.cos(a), sa = Math.sin(a);
      const px = Math.sign(ca) * Math.pow(Math.abs(ca), e), py = Math.sign(sa) * Math.pow(Math.abs(sa), e);
      out.push([x + w * px * (py > 0 ? top : bottom), y + h * py, z]);
    }
    return out;
  }
  const cw = w * cut, ch = h * cut, wt = w * top, wb = w * bottom;
  // counter-clockwise seen from -Z (the nose), starting at the right side
  return [
    [x + w, y - h + ch, z], [x + w, y + h - ch, z], [x + wt - cw, y + h, z], [x - wt + cw, y + h, z],
    [x - w, y + h - ch, z], [x - w, y - h + ch, z], [x - wb + cw, y - h, z], [x + wb - cw, y - h, z],
  ];
}

/**
 * Smooth normals across gentle bends and sharp ones across hard edges, for a geometry of separate triangles.
 * `cosLimit` is the cosine of the largest angle that is still smoothed.
 */
export function creaseNormals(g, cosLimit = 0.72) {
  const p = g.attributes.position, n = p.count, tri = n / 3;
  const fn = new Float32Array(tri * 3), key = new Array(n), at = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < tri; t++) {
    a.fromBufferAttribute(p, t * 3); b.fromBufferAttribute(p, t * 3 + 1); c.fromBufferAttribute(p, t * 3 + 2);
    b.sub(a); c.sub(a); b.cross(c);                       // length = twice the area: big faces weigh more
    fn[t * 3] = b.x; fn[t * 3 + 1] = b.y; fn[t * 3 + 2] = b.z;
  }
  for (let i = 0; i < n; i++) {
    const k = Math.round(p.getX(i) * 500) + ',' + Math.round(p.getY(i) * 500) + ',' + Math.round(p.getZ(i) * 500);
    key[i] = k; let l = at.get(k); if (!l) at.set(k, l = []); l.push((i / 3) | 0);
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const t = (i / 3) | 0, x = fn[t * 3], y = fn[t * 3 + 1], z = fn[t * 3 + 2], l = Math.hypot(x, y, z) || 1;
    let sx = 0, sy = 0, sz = 0;
    for (const u of at.get(key[i])) {
      const ux = fn[u * 3], uy = fn[u * 3 + 1], uz = fn[u * 3 + 2], ul = Math.hypot(ux, uy, uz) || 1;
      if ((x * ux + y * uy + z * uz) / (l * ul) >= cosLimit) { sx += ux; sy += uy; sz += uz; }
    }
    const sl = Math.hypot(sx, sy, sz) || 1;
    out[i * 3] = sx / sl; out[i * 3 + 1] = sy / sl; out[i * 3 + 2] = sz / sl;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}

/** Give a geometry box-projected texture coordinates: 1 texture repeat per `scale` metres. */
export function boxUV(g, scale) {
  const p = g.attributes.position, nrm = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i)), az = Math.abs(nrm.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else if (ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / scale; uv[i * 2 + 1] = v / scale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** An additive glow that always faces the camera. */
export function flare(texture, colour, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, color: colour, blending: THREE.AdditiveBlending,
    depthWrite: false, transparent: true, toneMapped: false }));
  s.scale.set(size, size, 1);
  return s;
}


// ------------------------------------------------------------------------------------------ drive plumes
const PLUME_VERT = `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const PLUME_FRAG = `precision highp float; uniform vec3 uColour; uniform float uPower; uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){
  float along = vUv.y;                                   // 0 at the nozzle, 1 at the tip
  float facing = pow(clamp(abs(dot(normalize(vN + vec3(0.0, 0.0, 1e-5)), normalize(vV + vec3(0.0, 0.0, 1e-5)))), 1e-4, 1.0), 1.6);
  float diamonds = 0.75 + 0.25 * sin(along * 26.0 - uTime * 30.0);
  float flick = 0.9 + 0.1 * sin(uTime * 61.0 + along * 9.0);
  float a = pow(max(1.0 - along, 1e-4), 1.7) * facing * diamonds * flick * uPower;
  vec3 col = mix(uColour, vec3(1.0), pow(max(1.0 - along, 1e-4), 5.0) * 0.8);
  gl_FragColor = vec4(col * a * 2.2, 1.0);
}`;
/** A cone of drive light along +Z from the origin. Scale z with the throttle; set material.uniforms.uPower. */
export function plume(colour, radius, length) {
  const g = new THREE.CylinderGeometry(radius * 0.18, radius, length, 24, 10, true);
  g.translate(0, length / 2, 0); g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: PLUME_VERT, fragmentShader: PLUME_FRAG,
    uniforms: { uColour: { value: new THREE.Color(colour) }, uPower: { value: 1 }, uTime: { value: 0 } },
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  m.userData.noShadow = true;
  return m;
}

/** Words painted on a see-through plate (ship names, numbers). Returns a mesh `width` metres wide facing +Z. */
export function nameplate(text, width, colour = '#d8e2ea') {
  const c = canvas(1024, 160), g = c.getContext('2d');
  g.font = '600 110px "Helvetica Neue", Arial, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
  g.fillStyle = colour; g.globalAlpha = 0.85;
  const w = Math.min(980, g.measureText(text).width);
  g.fillText(text, 512, 84, 980);
  const t = tex(c, false);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 160 / 1024),
    new THREE.MeshStandardMaterial({ map: t, transparent: true, metalness: 0.2, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.userData.noShadow = true; m.userData.inkWidth = w / 1024 * width;
  return m;
}
