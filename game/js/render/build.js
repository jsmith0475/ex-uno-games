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
  const S = 512, r = rand(o.seed || 1);
  const col = canvas(S, S), bump = canvas(S, S), glow = canvas(S, S);
  const c = col.getContext('2d'), b = bump.getContext('2d'), g = glow.getContext('2d');
  const base = new THREE.Color(o.base);
  c.fillStyle = o.base; c.fillRect(0, 0, S, S);
  b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  // panels: a recursive split of the square
  const panels = [];
  (function split(x, y, w, h, d) {
    if (d <= 0 || (w < 48 && h < 48) || (d < 3 && r() < 0.18)) { panels.push([x, y, w, h]); return; }
    if (w > h) { const k = Math.round(w * (0.35 + r() * 0.3) / 8) * 8; split(x, y, k, h, d - 1); split(x + k, y, w - k, h, d - 1); }
    else { const k = Math.round(h * (0.35 + r() * 0.3) / 8) * 8; split(x, y, w, k, d - 1); split(x, y + k, w, h - k, d - 1); }
  })(0, 0, S, S, 6);
  for (const [x, y, w, h] of panels) {
    const v = (r() - 0.5) * o.vary + (r() < 0.08 ? (r() < 0.5 ? -0.07 : 0.05) : 0);
    const k = base.clone().offsetHSL(o.rust ? (r() - 0.5) * 0.04 : 0, o.rust ? (r() - 0.5) * 0.2 : 0, v);
    c.fillStyle = '#' + k.getHexString(); c.fillRect(x, y, w, h);
    c.strokeStyle = o.seam; c.globalAlpha = o.rust ? 0.9 : 0.45; c.lineWidth = 1.5; c.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5); c.globalAlpha = 1;
    b.strokeStyle = '#3a3a3a'; b.lineWidth = 2; b.strokeRect(x + 1, y + 1, w - 2, h - 2);
    const lift = 128 + Math.round((r() - 0.5) * 26);
    b.fillStyle = `rgb(${lift},${lift},${lift})`; b.fillRect(x + 2, y + 2, w - 4, h - 4);
    // small fittings
    if (r() < 0.3) { c.fillStyle = 'rgba(0,0,0,0.3)'; const fw = 6 + r() * 14, fh = 3 + r() * 6; c.fillRect(x + 6 + r() * Math.max(1, w - fw - 12), y + 6 + r() * Math.max(1, h - fh - 12), fw, fh); }
    if (r() < 0.12) { b.fillStyle = '#b0b0b0'; b.fillRect(x + w * 0.3, y + h * 0.3, w * 0.4, h * 0.4); c.fillStyle = 'rgba(255,255,255,0.04)'; c.fillRect(x + w * 0.3, y + h * 0.3, w * 0.4, h * 0.4); }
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
  return { map: tex(col), bumpMap: tex(bump, true, false), emissiveMap: o.lights ? tex(glow) : null };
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
  return new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bumpMap, bumpScale: o.bump ?? 0.8,
    emissiveMap: t.emissiveMap, emissive: t.emissiveMap ? new THREE.Color(0xffffff) : new THREE.Color(0),
    emissiveIntensity: o.lightPower ?? 1.6, metalness: o.metal ?? 0.7, roughness: o.rough ?? 0.46, flatShading: true });
}
export function glowMaterial(colour, power = 2) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power), toneMapped: false });
  return m;
}
export function plainMaterial(colour, o = {}) {
  return new THREE.MeshStandardMaterial({ color: colour, metalness: o.metal ?? 0.6, roughness: o.rough ?? 0.5, flatShading: o.flat ?? true,
    emissive: o.emissive ?? 0, emissiveIntensity: o.power ?? 1 });
}

// ------------------------------------------------------------------------------------------ the builder
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

export class Builder {
  constructor(uvScale = 40) { this.parts = new Map(); this.uvScale = uvScale; }

  /** Add any geometry under a material, placed at (x, y, z) with Euler rotation and scale. */
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, keepUV = false) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
    g.applyMatrix4(_m);
    g.computeVertexNormals();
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
  const cw = w * cut, ch = h * cut, wt = w * top, wb = w * bottom;
  // counter-clockwise seen from -Z (the nose), starting at the right side
  return [
    [x + w, y - h + ch, z], [x + w, y + h - ch, z], [x + wt - cw, y + h, z], [x - wt + cw, y + h, z],
    [x - w, y + h - ch, z], [x - w, y - h + ch, z], [x - wb + cw, y - h, z], [x + wb - cw, y - h, z],
  ];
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
