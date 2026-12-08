// The craft of the game, built in code. All original designs for this fan project: a carrier-transport with a lit
// hangar gallery and twin ring drives, a four-pod interceptor, a disc drop-ship with a glowing gravity drive and no
// flames, a raider welded from scrap, and a wheel station. Ships run along Z with the nose at -Z and +Y up.
import * as THREE from 'three';
import { Builder, hullMaterial, glowMaterial, plainMaterial, windowBand, glowTexture, flare, rand, plume, nameplate } from './build.js';
import { getGLB } from './glb.js';

const TEAL = 0x35f5d0, BLUE = 0x58b8ff, WARM = 0xffc98a, ORANGE = 0xff7a2a;
let _m = null;
function mats() {
  if (_m) return _m;
  _m = {
    hull: hullMaterial({ base: '#6d737a', vary: 0.06, seam: '#2c3036', lights: '#cfefff', lightChance: 0.1, grime: 1.2, wear: 1.1, seed: 11 }),
    armor: hullMaterial({ base: '#a4a9ae', vary: 0.05, seam: '#3a3f45', lights: null, lightChance: 0, grime: 0.9, wear: 1, seed: 5, rough: 0.42 }),
    dark: hullMaterial({ base: '#30353b', vary: 0.05, seam: '#15171a', lights: '#9fe', lightChance: 0.05, grime: 1.1, wear: 1, seed: 23, rough: 0.6 }),
    deck: plainMaterial(0x24313a, { rough: 0.8, metal: 0.3 }),
    rust: hullMaterial({ base: '#5e3a2a', vary: 0.08, seam: '#1e0f08', lights: '#ffb060', lightChance: 0.07, grime: 1.6, seed: 31, rust: true, rough: 0.82, metal: 0.4, bump: 2 }),
    rust2: hullMaterial({ base: '#463a34', vary: 0.07, seam: '#150d08', lights: null, lightChance: 0, grime: 1.8, seed: 37, rust: true, rough: 0.85, metal: 0.45, bump: 2 }),
    station: hullMaterial({ base: '#a59b8a', vary: 0.09, seam: '#3a342b', lights: '#ffd9a0', lightChance: 0.16, grime: 1, wear: 0.85, seed: 41 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0a1418, metalness: 0.9, roughness: 0.08 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x0c1830, metalness: 0.8, roughness: 0.3, emissive: 0x06224a, emissiveIntensity: 0.6, flatShading: true }),
    teal: glowMaterial(TEAL, 1.7), tealSoft: glowMaterial(TEAL, 0.5), blue: glowMaterial(BLUE, 2.0), warm: glowMaterial(WARM, 1.5),
    orange: glowMaterial(ORANGE, 2.0), red: glowMaterial(0xff3020, 2.0), white: glowMaterial(0xffffff, 1.6),
    glow: glowTexture(0, 2.2), disc: glowTexture(0.0, 1.2),
  };
  return _m;
}

// ------------------------------------------------------------------------------------------ greebling
// Real ships are not bare shells: their hulls are crusted with conduits, junction boxes, vents, pipe runs,
// sensor masts and dishes — the small mechanical clutter ("greebles") that gives a surface scale and life.
// These helpers sample a lofted hull's curved surface so the detail sits ON it, then scatter graded clutter:
// a few big hero features, more medium boxes, many small pipes, clustered where a ship does its work.
function sampleHull(sections, z) {
  let a = sections[0], b = sections[sections.length - 1];
  for (let i = 0; i < sections.length - 1; i++) if (z >= sections[i].z && z <= sections[i + 1].z) { a = sections[i]; b = sections[i + 1]; break; }
  const t = (z - a.z) / ((b.z - a.z) || 1);
  return { w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t, y: (a.y || 0) + ((b.y || 0) - (a.y || 0)) * t };
}
function deckY(sec, u, round = 2.6) { const k = Math.min(1, Math.abs(u)); return sec.y + sec.h * Math.pow(Math.max(0, 1 - Math.pow(k, round)), 1 / round); }
function sideX(sec, v, round = 2.6) { const k = Math.min(1, Math.abs(v)); return sec.w * Math.pow(Math.max(0, 1 - Math.pow(k, round)), 1 / round); }

/** Crust a lofted hull (given its cross-sections) in graded mechanical detail. */
function greeble(b, M, sections, o = {}) {
  const r = rand(o.seed || 7), round = o.round || 2.6, scl = o.scale || 1;
  const z0 = o.zMin ?? sections[0].z + 6 * scl, z1 = o.zMax ?? sections[sections.length - 1].z - 6 * scl, span = z1 - z0;
  const metals = [M.dark, M.hull, M.armor], pick = () => metals[(r() * metals.length) | 0];
  // lengthwise conduit runs with junction boxes, following the deck camber
  for (let i = 0; i < (o.conduits ?? 5); i++) {
    const u = r() * 1.5 - 0.75, gz0 = z0 + r() * span * 0.35, gz1 = gz0 + span * (0.25 + r() * 0.5);
    const rad = (0.5 + r() * 1.3) * scl, mat = pick(), segs = 6 + (r() * 6 | 0);
    for (let s = 0; s < segs; s++) {
      const za = gz0 + (gz1 - gz0) * s / segs, zb = gz0 + (gz1 - gz0) * (s + 1) / segs, sec = sampleHull(sections, (za + zb) / 2);
      const x = u * sec.w, y = deckY(sec, u, round) + rad * 0.3;
      b.tube(mat, rad, rad, (zb - za) * 1.06, x, y, (za + zb) / 2, 7);
      if (s % 3 === 0) b.box(M.dark, rad * 3.4, rad * 2.6, rad * 3.4, x, y + rad * 0.5, za);           // junction bracket
    }
  }
  // junction boxes, raised panels and slatted vents on the deck
  for (let i = 0; i < (o.blocks ?? 60); i++) {
    const z = z0 + r() * span, sec = sampleHull(sections, z), u = r() * 1.6 - 0.8, x = u * sec.w, y = deckY(sec, u, round), t = r();
    if (t < 0.42) { const w = (2 + r() * 6) * scl, h = (0.8 + r() * 2.6) * scl, d = (2 + r() * 7) * scl; b.box(pick(), w, h, d, x, y + h * 0.4, z, 0, (r() - 0.5) * 0.2, 0); }
    else if (t < 0.72) { const w = (5 + r() * 15) * scl, d = (5 + r() * 18) * scl; b.box(M.armor, w, (0.5 + r() * 0.8) * scl, d, x, y + 0.3 * scl, z, 0, (r() - 0.5) * 0.08, 0); }
    else { const w = (3 + r() * 6) * scl, d = (3 + r() * 8) * scl; b.box(M.dark, w, 1.0 * scl, d, x, y, z);
      for (let k = -1; k <= 1; k++) b.box(M.hull, w * 0.9, 0.5 * scl, 0.5 * scl, x, y + 0.7 * scl, z + k * d * 0.28); }
  }
  // pipe bundles clinging to the flanks
  for (const s of [-1, 1]) for (let i = 0; i < (o.pipes ?? 3); i++) {
    const v = 0.1 + r() * 0.6, gz0 = z0 + r() * span * 0.4, gz1 = gz0 + span * (0.3 + r() * 0.4), rad = (0.4 + r() * 0.8) * scl, n = 2 + (r() * 3 | 0);
    for (let p = 0; p < n; p++) for (let sg = 0; sg < 5; sg++) {
      const za = gz0 + (gz1 - gz0) * sg / 5, zb = gz0 + (gz1 - gz0) * (sg + 1) / 5, sec = sampleHull(sections, (za + zb) / 2);
      b.tube(pick(), rad, rad, (zb - za) * 1.06, s * (sideX(sec, v, round) + rad), sec.y + v * sec.h + p * rad * 2.3, (za + zb) / 2, 6);
    }
  }
  // sensor masts with a warning light, and a couple of dishes — the hero clutter
  for (let i = 0; i < (o.masts ?? 3); i++) {
    const z = z0 + r() * span, sec = sampleHull(sections, z), u = (r() - 0.5) * 0.4, x = u * sec.w, y = deckY(sec, u, round), hgt = (3 + r() * 7) * scl;
    b.tube(M.dark, 0.2 * scl, 0.35 * scl, hgt, x, y + hgt / 2, z, 6, 0); b.box(M.dark, 0.9 * scl, 0.9 * scl, 0.9 * scl, x, y + hgt * 0.5, z); b.box(M.warm, 0.3 * scl, 0.3 * scl, 0.3 * scl, x, y + hgt + 0.3 * scl, z);
  }
  for (let i = 0; i < (o.dishes ?? 2); i++) {
    const z = z0 + span * (0.3 + r() * 0.5), sec = sampleHull(sections, z), u = (r() - 0.5) * 0.6, x = u * sec.w, y = deckY(sec, u, round), post = (1.5 + r() * 2) * scl;
    b.tube(M.dark, 0.3 * scl, 0.3 * scl, post, x, y + post / 2, z, 6, 0);
    b.add(M.armor, new THREE.SphereGeometry((2 + r() * 2.5) * scl, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), x, y + post, z, -0.5 + r() * 0.4, r() * 3, 0, 1, 0.5, 1);
  }
  // raised armour strakes running the length, for the heavy ridged-plating silhouette
  for (let i = 0; i < (o.strakes ?? 4); i++) {
    const u = r() * 1.4 - 0.7, rz0 = z0 + r() * span * 0.2, rz1 = rz0 + span * (0.4 + r() * 0.5), wdt = (1.5 + r() * 3) * scl;
    for (let s = 0; s < 10; s++) { const za = rz0 + (rz1 - rz0) * s / 10, zb = rz0 + (rz1 - rz0) * (s + 1) / 10, sec = sampleHull(sections, (za + zb) / 2);
      b.box(M.armor, wdt, (0.8 + r() * 1.2) * scl, (zb - za) * 1.03, u * sec.w, deckY(sec, u, round) + 0.4 * scl, (za + zb) / 2); }
  }
  // transverse rib bands: rows of raised armour segments across the deck, following its camber
  const ribs = o.ribs ?? 6;
  for (let i = 0; i < ribs; i++) {
    const z = z0 + span * (i + 0.5) / ribs + (r() - 0.5) * span * 0.04, sec = sampleHull(sections, z);
    for (let u = -0.85; u <= 0.85; u += 0.17) { const uu = u + (r() - 0.5) * 0.05;
      b.box(M.dark, (2.5 + r() * 2) * scl, (1.1 + r() * 1.3) * scl, (3 + r() * 2) * scl, uu * sec.w, deckY(sec, uu, round) + 0.5 * scl, z); }
  }
}

function driveDisc(colour, radius) {
  const M = mats();
  const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), new THREE.MeshBasicMaterial({ map: M.disc, color: colour,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  return m;
}

// ------------------------------------------------------------------------------------------ your ship (400 m)
export function buildCarrier(e) {
  const M = mats(), b = new Builder(72), r = rand(101);
  // rounded cross-sections: flat-ish sides and deck with softly radiused edges, so the hull reads as a sculpted
  // capital ship rather than a chamfered box. High point count lets the normal-smoother curve the surface.
  const HR = { n: 28, round: 2.7 }, HR2 = { n: 24, round: 2.5 };
  // prow: a long hull that swells from a fine nose, its underside tucked and its back gently cambered
  const PROW = [
    { z: -200, w: 2.2, h: 1.6, y: -3, round: 3 }, { z: -186, w: 8, h: 4.6, y: -2.6 }, { z: -168, w: 13.5, h: 6.4, y: -2 },
    { z: -150, w: 19, h: 8.4, y: -1.5 }, { z: -128, w: 25, h: 10.6, y: -1 }, { z: -105, w: 30, h: 12.8 },
    { z: -86, w: 33.8, h: 14.6 }, { z: -72, w: 36, h: 15.6 }, { z: -58, w: 38, h: 16.5 },
  ];
  b.loft(M.hull, PROW.map(q => ({ ...HR, ...q })));
  b.loft(M.armor, [
    { z: -197, w: 1.8, h: 0.5, y: -1.4 }, { z: -150, w: 15.5, h: 0.7, y: 6.9 }, { z: -106, w: 25, h: 0.7, y: 12.9 }, { z: -74, w: 30, h: 0.7, y: 16 },
  ]);
  for (const s of [-1, 1]) {
    b.box(M.armor, 1.2, 9, 60, s * 26.5, 2, -112, 0, s * 0.22, 0);
    b.box(M.teal, 0.5, 0.7, 44, s * 22.2, -3.2, -128, 0, s * 0.265, 0);          // running light
    b.box(M.dark, 3, 3, 26, s * 30, -9, -86, 0, s * 0.1, 0);
  }
  // mid body: a narrow core between two open hangar galleries
  b.loft(M.dark, [{ z: -58, w: 20, h: 16.5 }, { z: 102, w: 20, h: 16.5 }].map(q => ({ ...HR2, ...q })), false);
  for (const s of [-1, 1]) {
    b.box(M.hull, 18.5, 4.5, 160, s * 29, 14.5, 22);                             // gallery roof
    b.box(M.hull, 18.5, 4.5, 160, s * 29, -14.5, 22);                            // gallery floor
    b.box(M.armor, 1.2, 4.6, 160, s * 38.4, 14.5, 22);
    b.box(M.armor, 1.2, 4.6, 160, s * 38.4, -14.5, 22);
    for (let z = -50; z <= 90; z += 20) { b.box(M.hull, 2.6, 24.5, 3.2, s * 37, 0, z); b.box(M.teal, 0.4, 20, 0.5, s * 35.6, 0, z + 1.9); }
    b.box(M.tealSoft, 0.6, 21, 156, s * 20.5, 0, 22);                            // lit back wall
    b.box(M.deck, 16.5, 0.8, 156, s * 29, -11.9, 22);
    for (let z = -40; z <= 80; z += 20) b.box(M.teal, 12, 0.25, 0.6, s * 29, -11.4, z);   // deck guide lights
    for (let z = -50; z <= 90; z += 10) b.box(M.white, 0.5, 0.4, 1.4, s * 29, 12.1, z);    // ceiling lamps
    // craft waiting in the gallery
    for (const z of s < 0 ? [-40, 0, 60, 80] : [-40, -20, 40, 80]) {
      b.loft(M.armor, [{ z: -5, w: 0.3, h: 0.3 }, { z: -1, w: 1.6, h: 1 }, { z: 4, w: 2.4, h: 1.1 }, { z: 5, w: 1, h: 0.8 }].map(q => ({ ...q, z: q.z + z, x: s * 28, y: -10 })));
      b.box(M.dark, 9, 0.3, 3, s * 28, -10.2, z + 2.5);
    }
  }
  // aft body, tapering to the drive mounts
  b.loft(M.hull, [{ z: 102, w: 38, h: 16.5 }, { z: 120, w: 35, h: 15.5 }, { z: 138, w: 29, h: 13.4 }, { z: 152, w: 22, h: 11 }, { z: 166, w: 15.5, h: 8.2 }, { z: 178, w: 11, h: 6 }].map(q => ({ ...HR, ...q })));
  // spine and bridge — rounded dorsal fairings
  b.loft(M.hull, [{ z: -34, w: 9, h: 3, y: 19 }, { z: -12, w: 14, h: 5, y: 21 }, { z: 74, w: 15, h: 6, y: 22 }, { z: 104, w: 9, h: 4, y: 20 }].map(q => ({ n: 20, round: 2.6, ...q })));
  b.loft(M.armor, [{ z: 30, w: 6, h: 4, y: 31 }, { z: 40, w: 8.5, h: 5.5, y: 33 }, { z: 64, w: 8.5, h: 5.5, y: 33 }, { z: 76, w: 5, h: 3.5, y: 31 }].map(q => ({ n: 18, round: 2.4, ...q })));
  b.box(M.warm, 14, 1.1, 0.6, 0, 35, 32.2, 0.5, 0, 0);
  b.box(M.warm, 0.5, 1.0, 20, 8.6, 34.5, 52); b.box(M.warm, 0.5, 1.0, 20, -8.6, 34.5, 52);
  b.tube(M.dark, 0.5, 0.8, 30, 4, 52, 62, 6, 0); b.tube(M.dark, 0.3, 0.5, 20, -5, 47, 68, 6, 0);
  b.box(M.red, 0.9, 0.9, 0.9, 4, 67.4, 62);
  b.add(M.armor, new THREE.SphereGeometry(5, 12, 8), 0, 39, 14, 0, 0, 0, 1, 0.7, 1);
  b.loft(M.dark, [{ z: -92, w: 7, h: 4, y: -17 }, { z: -44, w: 12, h: 6, y: -20.5 }, { z: 112, w: 12, h: 6, y: -20.5 }, { z: 144, w: 6, h: 3, y: -16 }].map(q => ({ n: 20, round: 2.6, ...q })));
  // crust the long foredeck and aft deck in armour plating detail, as on the cruiser
  greeble(b, M, PROW, { seed: 303, round: 2.7, zMin: -184, zMax: -64, conduits: 6, blocks: 80, pipes: 4, masts: 1, dishes: 1, strakes: 4, ribs: 6 });
  // deck clutter on the roofs and spine
  for (let i = 0; i < 46; i++) {
    const s = r() < 0.5 ? -1 : 1, top = r() < 0.7;
    const w = 3 + r() * 8, h = 0.5 + r() * 1.6, d = 5 + r() * 18;
    b.box(r() < 0.75 ? M.hull : M.dark, w, h, d, s * (22 + r() * 13), (top ? 1 : -1) * (16.8 + h / 2), -52 + r() * 148);
  }
  for (let i = 0; i < 16; i++) b.box(M.dark, 2 + r() * 5, 0.6 + r() * 1.6, 4 + r() * 12, (r() - 0.5) * 22, 27.5 + r(), -8 + r() * 100);
  // twin ring drives
  const fx = new THREE.Group();
  for (const s of [-1, 1]) {
    const x = s * 44, z = 176;
    b.loft(M.dark, [{ z: 134, w: 15, h: 4.5, x: s * 28 }, { z: 170, w: 13, h: 3.5, x: s * 32 }].map(q => ({ n: 16, round: 2.6, ...q })));
    b.add(M.hull, new THREE.TorusGeometry(36, 4.6, 16, 96), x, 0, z, 0, 0, 0, 1, 1, 3.0);
    b.add(M.armor, new THREE.TorusGeometry(40, 1.3, 10, 96), x, 0, z - 6, 0, 0, 0, 1, 1, 3);
    for (let k = 0; k < 24; k++) { const a = k / 24 * 6.2832; b.box(M.dark, 2.2, 1.0, 16, x + Math.sin(a) * 40.6, Math.cos(a) * 40.6, z + 1, 0, 0, -a); }
    b.ring(M.teal, 31.6, 1.7, x, 0, z + 9, 64, 8);
    b.ring(M.teal, 31.9, 0.6, x, 0, z - 10, 64, 6);
    b.tube(M.dark, 4, 7, 40, x, 0, z - 4, 10);
    b.tube(M.teal, 2.6, 2.6, 1.2, x, 0, z + 16.4, 12);
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.52; b.box(M.dark, 2.4, 28, 4, x + Math.sin(a) * 18, Math.cos(a) * 18, z, 0, 0, -a); }
    const disc = driveDisc(TEAL, 31); disc.position.set(x, 0, z + 10); fx.add(disc);
    const fl = flare(M.glow, TEAL, 150); fl.position.set(x, 0, z + 18); fx.add(fl);
    const pl = plume(TEAL, 30, 260); pl.position.set(x, 0, z + 12); fx.add(pl);
  }
  const g = b.build('carrier');
  g.add(fx);
  for (const s of [-1, 1]) {
    const np = nameplate(e && e.name ? e.name.toUpperCase() : 'RSN WINDWARD', 46); np.position.set(s * 39.05, 14.5, -20); np.rotation.y = s * Math.PI / 2; g.add(np);
  }
  g.userData.update = (e, dt, t) => {
        for (const c of fx.children) { if (c.isSprite) { c.material.opacity = 0.10 + 0.30 * e.throttle; c.scale.setScalar(90 + 60 * e.throttle); } else if (c.material.uniforms) { c.material.uniforms.uPower.value = 0.28 * e.throttle; c.material.uniforms.uTime.value = t; c.scale.z = 0.15 + 0.85 * e.throttle; c.visible = e.throttle > 0.02; } else c.material.opacity = 0.08 + 0.22 * e.throttle; }
  };
  return g;
}

// ------------------------------------------------------------------------------------------ interceptor (18 m)
export function buildInterceptor() {
  const M = mats(), b = new Builder(5);
  const RND = { n: 20, round: 3.2 };
  b.loft(M.armor, [
    { z: -9, w: 0.12, h: 0.08, y: -0.25 }, { z: -7.6, w: 0.34, h: 0.22, y: -0.2 }, { z: -5.2, w: 0.75, h: 0.5, y: -0.1 }, { z: -3.2, w: 1.05, h: 0.74, y: -0.03 }, { z: -1.5, w: 1.25, h: 0.9 },
    { z: 0.8, w: 1.42, h: 1.0 }, { z: 3, w: 1.5, h: 1.05 }, { z: 5.2, w: 1.4, h: 0.98 }, { z: 6.8, w: 1.2, h: 0.85 }, { z: 8.4, w: 0.6, h: 0.5 },
  ].map(q => ({ ...q, ...RND })));
  b.add(M.glass, new THREE.SphereGeometry(1, 24, 16), 0, 0.72, -1.9, 0, 0, 0, 0.72, 0.55, 2.3);
  b.add(M.dark, new THREE.TorusGeometry(1, 0.06, 6, 24), 0, 0.74, -1.9, Math.PI / 2, 0, 0, 0.74, 2.34, 1);
  b.loft(M.hull, [{ z: -0.5, w: 1.4, h: 0.13, y: -0.2 }, { z: 3.4, w: 5.4, h: 0.1, y: -0.2 }, { z: 6.2, w: 6.2, h: 0.08, y: -0.2 }, { z: 7.2, w: 1.3, h: 0.1, y: -0.2 }]);
  b.loft(M.hull, [{ z: 3.6, w: 0.16, h: 0.2, y: 0.7 }, { z: 6.4, w: 0.14, h: 1.9, y: 1.3 }, { z: 7.6, w: 0.1, h: 1.5, y: 1.6 }]);                         // fin
  b.box(M.teal, 0.12, 0.12, 5, 1.32, 0.35, 1.5); b.box(M.teal, 0.12, 0.12, 5, -1.32, 0.35, 1.5);
  for (const s of [-1, 1]) { b.tube(M.dark, 0.11, 0.14, 6.4, s * 0.95, -0.75, -4.6, 6); b.box(M.dark, 0.5, 0.5, 2.6, s * 0.95, -0.7, -1); }
  const fx = new THREE.Group();
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x = sx * 4.5, y = sy * 2.0, z = 5.4;
    b.tube(M.dark, 0.62, 0.86, 4.4, x, y, z, 24);
    b.tube(M.armor, 0.9, 0.9, 1.4, x, y, z - 0.6, 24);
    b.tube(M.dark, 0.86, 0.5, 0.7, x, y, z - 2.5, 24);
    b.add(M.dark, new THREE.TorusGeometry(0.66, 0.07, 6, 24), x, y, z + 2.2);
    b.box(M.hull, 4.6, 0.22, 1.5, sx * 2.4, sy * 1.0, 5.0, 0, 0, sx * sy * 0.43);     // strut
    b.tube(M.blue, 0.6, 0.6, 0.12, x, y, z + 2.22, 12);
    const fl = flare(M.glow, BLUE, 5); fl.position.set(x, y, z + 2.6); fx.add(fl);
    const pl = plume(BLUE, 0.56, 9); pl.position.set(x, y, z + 2.25); fx.add(pl);
  }
  const g = b.build('interceptor');
  g.add(fx);
  g.userData.update = (e, dt, t) => { for (const c of fx.children) { if (c.isSprite) { c.material.opacity = 0.25 + 0.4 * e.throttle; c.scale.setScalar(1.6 + 2.0 * e.throttle); } else { c.material.uniforms.uPower.value = 0.25 + 0.9 * e.throttle; c.material.uniforms.uTime.value = t; c.scale.z = 0.25 + 0.9 * e.throttle; } } };
  return g;
}

// ------------------------------------------------------------------------------------------ GEM drop-ship (120 m disc)
const LATTICE_VERT = `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const LATTICE_FRAG = `
varying vec3 vP; uniform float uTime; uniform float uPower;
void main(){
  float r = length(vP.xz) / 58.0, a = atan(vP.z, vP.x);
  float spokes = pow(abs(sin(a * 12.0 + r * 5.0)), 18.0) + pow(abs(sin(a * 12.0 - r * 5.0)), 18.0);
  float rings = pow(abs(sin(r * 26.0 - uTime * 1.4)), 10.0);
  float core = exp(-r * r * 5.0);
  float web = clamp(spokes * 0.8 + rings * 0.7, 0.0, 1.6) * smoothstep(1.0, 0.85, r);
  vec3 c = vec3(0.10, 0.95, 0.80) * (0.22 + web * 1.5 + core * 1.6) * uPower;
  gl_FragColor = vec4(c, 1.0);
}`;
export function buildLifter() {
  const M = mats(), g = new THREE.Group();
  g.name = 'lifter';
  const top = new THREE.LatheGeometry([[0, 14], [10, 13.6], [22, 12.2], [36, 9.6], [48, 6.6], [56, 3.4], [60, 0.8], [60.6, -0.6]].map(p => new THREE.Vector2(p[0], p[1])), 72);
  const silver = new THREE.MeshStandardMaterial({ color: 0xcfd4d8, metalness: 0.9, roughness: 0.28, normalMap: M.armor.normalMap, normalScale: new THREE.Vector2(0.6, 0.6) });
  if (silver.normalMap) silver.normalMap.repeat.set(1, 1);
  g.add(new THREE.Mesh(top, silver));
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(60.7, 59.2, 3.2, 96, 1, true), new THREE.MeshBasicMaterial({ map: windowBand('#ffd9a0', 9, 2), color: new THREE.Color(WARM).multiplyScalar(1.5), toneMapped: false }));
  rim.material.map.repeat.set(5, 1);
  rim.position.y = -2.2; g.add(rim);
  const under = new THREE.LatheGeometry([[59.2, -3.8], [44, -7.2], [24, -9.2], [0, -9.8]].map(p => new THREE.Vector2(p[0], p[1])), 72);
  const lattice = new THREE.ShaderMaterial({ vertexShader: LATTICE_VERT, fragmentShader: LATTICE_FRAG, uniforms: { uTime: { value: 0 }, uPower: { value: 1.4 } }, side: THREE.DoubleSide, toneMapped: false });
  g.add(new THREE.Mesh(under, lattice));
  // cabin domes
  const dome = new THREE.Mesh(new THREE.SphereGeometry(13, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.glass);
  dome.scale.set(1, 0.32, 1); dome.position.y = 12.6; g.add(dome);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(13.2, 0.7, 6, 40), silver); ring.rotation.x = Math.PI / 2; ring.position.y = 12.9; g.add(ring);
  const blister = new THREE.Mesh(new THREE.SphereGeometry(8, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.glass);
  blister.scale.set(1.5, 0.4, 1); blister.position.set(0, 8.2, -36); g.add(blister);
  const win = new THREE.Mesh(new THREE.CylinderGeometry(12.6, 13.4, 1.6, 48, 1, true), rim.material); win.position.y = 11.6; g.add(win);
  const glow = flare(M.glow, TEAL, 170); glow.position.y = -14; g.add(glow);
  g.userData.update = (e, dt, t) => { lattice.uniforms.uTime.value = t; lattice.uniforms.uPower.value = e.docked ? 0.5 : 1.4; glow.material.opacity = e.docked ? 0.1 : 0.45; };
  return g;
}

// ------------------------------------------------------------------------------------------ raider (40 m)
export function buildRaider() {
  const M = mats(), b = new Builder(18), r = rand(202);
  // a lumpen welded body: rounded so it reads as a hammered hull, not a crystal, but kept irregular by its x-kinks
  b.loft(M.rust, [
    { z: -20, w: 2.6, h: 2.2, y: -1.2 }, { z: -14, w: 5.6, h: 4.2, x: 0.5, y: -0.4 }, { z: -4, w: 7.4, h: 5.4, x: 1 }, { z: 6, w: 6.4, h: 6, x: -0.6 },
    { z: 13, w: 5, h: 4.6 }, { z: 17, w: 3.6, h: 3.6 },
  ].map(q => ({ n: 18, round: 2.8, ...q })));
  // jaw
  for (let i = -2; i <= 2; i++) b.box(M.rust2, 0.7, 2.2, 3, i * 1.1 + 0.3, -3.2, -19.5, 0.5, 0, 0);
  // welded patches
  for (let i = 0; i < 34; i++) {
    const z = -14 + r() * 28, a = r() * 6.283, rad = 5.6 + r() * 1.2;
    b.box(r() < 0.5 ? M.rust2 : M.rust, 2 + r() * 4, 0.35, 2 + r() * 5, Math.cos(a) * rad * 1.05 + 0.3, Math.sin(a) * rad * 0.85, z, 0, 0, a + Math.PI / 2 + (r() - 0.5) * 0.3);
  }
  // pipes and tanks
  b.tube(M.rust2, 0.9, 0.9, 22, 7.2, 1.5, 2, 8); b.tube(M.rust2, 0.6, 0.6, 18, -6.6, -2.5, 3, 8);
  b.tube(M.rust, 2.2, 2.2, 8, -7.8, 1.8, 6, 10); b.tube(M.rust2, 1.6, 1.6, 6, 6.4, -3.6, -4, 10);
  b.box(M.rust2, 13, 0.5, 9, -11, -1, 6, 0, 0.2, 0.25);                             // a salvaged wing plate
  b.box(M.rust, 6, 0.4, 5, 9.5, 2.5, 9, 0, -0.3, -0.5);
  // drive
  b.tube(M.rust2, 5.4, 3.2, 6, 0, 0, 19.5, 12);
  b.tube(M.orange, 4.6, 4.6, 0.3, 0, 0, 22.4, 16);
  for (let k = 0; k < 6; k++) { const a = k * 1.047; b.box(M.rust, 0.5, 2.2, 6, Math.cos(a) * 5, Math.sin(a) * 5, 19, 0, 0, a + 1.57); }
  // guns
  b.box(M.rust2, 3.4, 2.2, 4, 0.5, 6.6, -6); b.tube(M.rust2, 0.3, 0.3, 9, -0.3, 7, -11.5, 6); b.tube(M.rust2, 0.3, 0.3, 9, 1.3, 7, -11.5, 6);
  b.box(M.rust2, 2, 1.6, 3, -7.6, -1, -8); b.tube(M.rust2, 0.28, 0.28, 7, -7.6, -1, -12.5, 6);
  // lamps
  b.box(M.orange, 1.2, 0.6, 0.2, 2.5, 1.5, -17.2); b.box(M.orange, 1.2, 0.6, 0.2, -1.5, 1.5, -17.5);
  b.box(M.orange, 0.3, 0.8, 1.6, 8.3, 0, -2); b.box(M.orange, 0.3, 0.8, 1.6, -6.3, 2, 4);
  const g = b.build('raider');
  const fl = flare(M.glow, ORANGE, 30); fl.position.set(0, 0, 23.5); g.add(fl);
  g.userData.update = (e) => { fl.material.opacity = 0.4 + 0.6 * e.throttle; fl.scale.setScalar(18 + 30 * e.throttle); };
  return g;
}

// ------------------------------------------------------------------------------------------ lift terminal (520 m wheel)
export function buildStation() {
  const M = mats(), g = new THREE.Group();
  g.name = 'station';
  const band = new THREE.MeshBasicMaterial({ map: windowBand('#ffd9a0', 17, 3), color: new THREE.Color(WARM).multiplyScalar(1.6), toneMapped: false, side: THREE.DoubleSide });
  band.map.repeat.set(10, 1);
  // the wheel (turns)
  const wb = new Builder(60);
  wb.add(M.station, new THREE.TorusGeometry(240, 19, 10, 96), 0, 0, 0, Math.PI / 2, 0, 0, 1, 1, 0.8);
  wb.add(M.dark, new THREE.TorusGeometry(240, 21.5, 4, 96), 0, 0, 0, Math.PI / 2, 0, 0, 1, 1, 0.22);
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI / 3;
    wb.box(M.station, 12, 9, 200, Math.sin(a) * 130, 0, Math.cos(a) * 130, 0, a, 0);
    wb.box(M.dark, 26, 14, 30, Math.sin(a) * 222, 0, Math.cos(a) * 222, 0, a, 0);
    wb.box(M.dark, 5, 16, 60, Math.sin(a) * 60, 0, Math.cos(a) * 60, 0, a, 0);
  }
  const wheel = wb.build('wheel');
  for (const [rad, h, y] of [[260.2, 9, 0], [219.8, 7, 0], [249, 5, 14.6], [249, 5, -14.6]]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, h, 128, 1, true), band); m.position.y = y; wheel.add(m);
  }
  g.add(wheel);
  // the still part: hub, spindle to the docking arms (toward the Earth, -Y), mast and solar wings
  const b = new Builder(60);
  b.tube(M.station, 46, 46, 44, 0, 0, 0, 24, 0);
  b.tube(M.dark, 50, 50, 8, 0, 0, 0, 24, 0);
  b.add(M.station, new THREE.SphereGeometry(45, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0, 22, 0, 0, 0, 0, 1, 0.55, 1);
  b.tube(M.station, 44, 30, 30, 0, -37, 0, 20, 0);
  b.tube(M.dark, 16, 18, 330, 0, -215, 0, 12, 0);     // the spindle, thick enough to read as a spine, not a wire
  for (const cy of [-120, -200, -280]) b.tube(M.station, 21, 21, 7, 0, cy, 0, 16, 0);  // collar rings so it reads structural at distance
  b.tube(M.station, 20, 20, 24, 0, -322, 0, 16, 0);
  b.tube(M.warm, 20.3, 20.3, 3, 0, -322, 0, 24, 0);
  b.tube(M.dark, 6, 2, 40, 0, -400, 0, 8, 0);
  for (let i = 0; i < 3; i++) {
    const a = (90 + 120 * i) * Math.PI / 180, x = -Math.sin(a) * 140, z = -Math.cos(a) * 140;
    const ang = Math.atan2(x, z);
    b.box(M.station, 9, 7, 124, x * 0.56, -316, z * 0.56, 0, ang, 0);
    b.tube(M.dark, 34, 30, 5, x, -313, z, 24, 0);
    b.tube(M.teal, 34.6, 34.6, 0.8, x, -312, z, 32, 0);
    b.box(M.warm, 4, 2, 4, x * 1.22, -316, z * 1.22);
  }
  b.tube(M.dark, 6, 9, 130, 0, 100, 0, 10, 0);
  b.box(M.red, 3, 3, 3, 0, 167, 0);
  // solar wings on a visible braced truss, brought in close to the mast so they never read as floating
  b.box(M.station, 290, 7, 7, 0, 96, 0);                                   // main spar straight through the mast
  b.box(M.station, 290, 4, 4, 0, 96, 20); b.box(M.station, 290, 4, 4, 0, 96, -20);  // two rails fore and aft of it
  for (let x = -132; x <= 132; x += 24) b.box(M.dark, 5, 5, 46, x, 96, 0); // cross-ties along the truss, so it reads solid
  for (const s of [-1, 1]) {
    b.box(M.station, 60, 6, 6, s * 40, 93, 0, 0, 0, 0.14 * s);             // a diagonal brace from the mast out to the wing
    for (const z of [34, -34]) {
      b.box(M.panel, 116, 1, 42, s * 118, 96, z);                          // the panel
      b.box(M.station, 120, 3, 3, s * 118, 96, z + 21); b.box(M.station, 120, 3, 3, s * 118, 96, z - 21); // its frame rails
    }
    b.box(M.station, 5, 5, 118, s * 118, 96, 0);                           // spine tying the two panels of the wing together
  }
  const still = b.build('core');
  const hubBand = new THREE.Mesh(new THREE.CylinderGeometry(46.4, 46.4, 26, 64, 1, true), band); still.add(hubBand);
  g.add(still);
  g.userData.update = (e) => { wheel.rotation.y = e.spin || 0; };
  return g;
}

// ------------------------------------------------------------------------------------------ tug (30 m)
export function buildTug() {
  const M = mats(), b = new Builder(9);
  const R = { n: 18, round: 4 };
  b.loft(M.hull, [{ z: -13, w: 2.2, h: 1.8 }, { z: -10, w: 4.2, h: 3.2 }, { z: -2, w: 4.6, h: 3.6 }, { z: 6, w: 4.2, h: 3.2 }, { z: 10, w: 3, h: 2.4 }].map(q => ({ ...q, ...R })));
  b.add(M.glass, new THREE.SphereGeometry(1, 20, 12), 0, 1.9, -10.2, 0, 0, 0, 2.6, 1.5, 2.6);
  b.box(M.orange, 8.6, 0.25, 0.5, 0, 3.7, -4); b.box(M.orange, 8.6, 0.25, 0.5, 0, 3.7, 4);
  for (const s of [-1, 1]) {
    b.box(M.dark, 3.2, 1.2, 14, s * 6.2, 0, 1);                                   // side sponsons
    b.tube(M.armor, 1.9, 1.9, 9, s * 8.2, 0, 4, 20);
    b.tube(M.dark, 1.5, 2.1, 2.4, s * 8.2, 0, 9.4, 20);
    b.tube(M.blue, 1.3, 1.3, 0.14, s * 8.2, 0, 10.62, 16);
    // grapple arms reaching aft and down
    b.box(M.dark, 0.6, 0.6, 11, s * 3.4, -3.6, 10, 0.25, s * -0.12, 0);
    b.box(M.armor, 0.5, 2.6, 0.5, s * 2.9, -5.4, 15.2);
    b.box(M.warm, 0.3, 0.3, 0.3, s * 2.9, -6.8, 15.2);
  }
  b.tube(M.dark, 0.25, 0.25, 6, 0, 5.4, 2, 6, 0); b.box(M.red, 0.5, 0.5, 0.5, 0, 8.6, 2);
  const fx = new THREE.Group();
  for (const s of [-1, 1]) { const pl = plume(BLUE, 1.2, 14); pl.position.set(s * 8.2, 0, 10.7); fx.add(pl); const fl = flare(M.glow, BLUE, 6); fl.position.set(s * 8.2, 0, 11.2); fx.add(fl); }
  const g = b.build('tug'); g.add(fx);
  g.userData.update = (e, dt, t) => { for (const c of fx.children) { if (c.isSprite) { c.material.opacity = 0.2 + 0.4 * e.throttle; c.scale.setScalar(3 + 4 * e.throttle); } else { c.material.uniforms.uPower.value = 0.2 + 0.9 * e.throttle; c.material.uniforms.uTime.value = t; c.scale.z = 0.25 + 0.9 * e.throttle; } } };
  return g;
}

// ------------------------------------------------------------------------------------------ escape pod (9 m)
export function buildPod() {
  const M = mats(), b = new Builder(5);
  b.add(M.armor, new THREE.SphereGeometry(1, 24, 16), 0, 0, 0, 0, 0, 0, 3.2, 3.2, 4.4);
  b.tube(M.dark, 3.3, 3.3, 1.2, 0, 0, 0.5, 24);
  b.tube(M.dark, 2.2, 1.4, 1.6, 0, 0, 4.6, 16);
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.78; b.add(M.glass, new THREE.SphereGeometry(0.7, 12, 8), Math.cos(a) * 2.5, Math.sin(a) * 2.5, -2.2); }
  b.box(M.orange, 0.5, 0.5, 0.5, 0, 3.5, 0.5);
  const beacon = flare(M.glow, 0x35f5d0, 10);
  const g = b.build('pod'); g.add(beacon);
  g.userData.update = (e, dt, t) => { beacon.material.opacity = e.delivered ? 0 : (Math.sin(t * 5 + e.id) > 0.6 ? 0.9 : 0.12); };
  return g;
}

// ------------------------------------------------------------------------------------------ rubble
export function buildDebris(e) {
  const M = mats(), r = rand(900 + (e ? e.id : 1)), b = new Builder(14), k = (e && e.size) || 1;
  if (e && e.noBump) {                                                           // a practice drone: a small bright target
    b.add(M.armor, new THREE.OctahedronGeometry(5, 0)); b.ring(M.orange, 6.4, 0.35, 0, 0, 0, 24, 6); b.ring(M.orange, 6.4, 0.35, 0, 0, 0, 24, 6, false, Math.PI / 2);
    const g = b.build('drone'); const fl = flare(M.glow, ORANGE, 18); fl.material.opacity = 0.5; g.add(fl); return g;
  }
  const geo = new THREE.IcosahedronGeometry(8 * k, 1), p = geo.attributes.position;
  const seen = new Map();
  for (let i = 0; i < p.count; i++) { const key = p.getX(i).toFixed(2) + p.getY(i).toFixed(2) + p.getZ(i).toFixed(2); if (!seen.has(key)) seen.set(key, 0.62 + r() * 0.7);
    const f = seen.get(key); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.8, p.getZ(i) * f); }
  b.add(r() < 0.5 ? M.dark : M.hull, geo);
  for (let i = 0; i < 4; i++) b.box(r() < 0.5 ? M.hull : M.armor, (2 + r() * 8) * k, (0.3 + r()) * k, (2 + r() * 9) * k, (r() - 0.5) * 9 * k, (r() - 0.5) * 7 * k, (r() - 0.5) * 9 * k, r() * 3, r() * 3, r() * 3);
  b.tube(M.dark, 0.4 * k, 0.4 * k, 16 * k, 0, 0, 0, 6, r() * 3, r() * 3, 0);
  return b.build('debris');
}

// ------------------------------------------------------------------------------------------ a broken wheel station
export function buildWreck() {
  const M = mats(), b = new Builder(60), r = rand(555);
  // what is left of the wheel: three arcs, a bent hub, torn spokes
  for (const [a0, len] of [[0.2, 1.7], [2.5, 1.1], [4.3, 1.5]]) {
    b.add(M.station, new THREE.TorusGeometry(160, 15, 10, 40, len), 0, 0, 0, Math.PI / 2, 0, a0, 1, 1, 0.8);
    b.add(M.dark, new THREE.TorusGeometry(160, 17, 4, 40, len), 0, 0, 0, Math.PI / 2, 0, a0, 1, 1, 0.22);
  }
  b.tube(M.station, 34, 34, 36, 0, 0, 0, 20, 0); b.tube(M.dark, 37, 37, 7, 0, 0, 0, 20, 0);
  for (const a of [0.5, 1.3, 2.9, 4.6, 5.4]) b.box(M.station, 9, 7, 60 + r() * 70, Math.sin(a) * 70, (r() - 0.5) * 8, Math.cos(a) * 70, (r() - 0.5) * 0.3, a, 0);
  for (let i = 0; i < 40; i++) { const a = r() * 6.28, d = 40 + r() * 150; b.box(r() < 0.5 ? M.dark : M.station, 2 + r() * 14, 0.6 + r() * 2, 3 + r() * 20, Math.sin(a) * d, (r() - 0.5) * 60, Math.cos(a) * d, r() * 3, r() * 3, r() * 3); }
  // the two sections with people in them, each with a port and a weak light
  b.box(M.station, 34, 22, 46, 150, 0, 0); b.tube(M.dark, 9, 9, 6, 172, 0, 0, 16, 0, 0, Math.PI / 2); b.box(M.warm, 0.6, 3, 10, 167.2, 6, 0);
  b.box(M.dark, 30, 18, 60, -150, 0, 0); b.tube(M.station, 9, 9, 6, -170, 0, 0, 16, 0, 0, Math.PI / 2); b.box(M.orange, 0.6, 2, 6, -165.2, 5, 0);
  b.tube(M.dark, 5, 7, 110, 0, 70, 0, 8, 0);
  const g = b.build('wreck');
  const l1 = flare(M.glow, WARM, 26), l2 = flare(M.glow, ORANGE, 22); l1.position.set(176, 0, 0); l2.position.set(-174, 0, 0); g.add(l1, l2);
  g.userData.update = (e, dt, t) => { l1.material.opacity = 0.5 + 0.3 * Math.sin(t * 7); l2.material.opacity = Math.sin(t * 3.1) > 0 ? 0.7 : 0.15; };
  return g;
}

// ------------------------------------------------------------------------------------------ buoy (12 m)
export function buildBuoy() {
  const M = mats(), b = new Builder(6);
  b.tube(M.armor, 2.2, 2.2, 5, 0, 0, 0, 16, 0);
  b.add(M.dark, new THREE.SphereGeometry(2.6, 16, 10), 0, 3.2, 0);
  b.tube(M.dark, 0.15, 0.15, 12, 0, -7, 0, 6, 0);
  b.add(M.dark, new THREE.ConeGeometry(3.4, 1.6, 20, 1, true), 0, 5.8, 0, Math.PI, 0, 0);
  for (const s of [-1, 1]) b.box(M.panel, 8, 0.15, 3.4, s * 6.4, 0, 0);
  const fl = flare(M.glow, WARM, 12);
  const g = b.build('buoy'); g.add(fl);
  g.userData.update = (e, dt, t) => { fl.material.opacity = Math.sin(t * 3 + e.id * 1.7) > 0.5 ? 0.9 : 0.1; };
  return g;
}

// ------------------------------------------------------------------------------------------ ice container (14 m)
export function buildCrate() {
  const M = mats(), b = new Builder(6);
  b.box(M.armor, 6, 6, 12); b.box(M.dark, 6.6, 6.6, 1.2, 0, 0, -4); b.box(M.dark, 6.6, 6.6, 1.2, 0, 0, 4);
  for (const [x, y] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) b.box(M.dark, 0.7, 0.7, 12.6, x * 3.1, y * 3.1, 0);
  b.box(M.tealSoft, 4.4, 0.2, 3, 0, 3.05, 0); b.box(M.orange, 0.5, 0.5, 0.5, 0, 3.6, 5.6);
  const beacon = flare(M.glow, TEAL, 9);
  const g = b.build('crate'); g.add(beacon);
  g.userData.update = (e, dt, t) => { beacon.material.opacity = e.delivered ? 0 : (Math.sin(t * 4 + e.id) > 0.5 ? 0.8 : 0.1); };
  return g;
}

// ------------------------------------------------------------------------------------------ keel section (90 m)
export function buildSection() {
  const M = mats(), b = new Builder(40), r = rand(909);
  const SECT = [{ z: -45, w: 22, h: 14 }, { z: 45, w: 22, h: 14 }];
  b.loft(M.hull, SECT.map(q => ({ ...q, n: 22, round: 2.6 })));
  greeble(b, M, SECT, { seed: 414, round: 2.6, scale: 0.8, zMin: -42, zMax: 42, conduits: 4, blocks: 36, pipes: 3, masts: 1, dishes: 0, strakes: 2, ribs: 4 });
  for (let i = 0; i < 6; i++) { const z = -40 + i * 16; b.box(M.dark, 46, 3, 2.4, 0, 0, z); b.box(M.dark, 3, 30, 2.4, 0, 0, z); }
  b.box(M.dark, 8, 8, 94, 0, -17, 0); b.box(M.armor, 30, 1.2, 80, 0, 14.4, 0);
  for (let i = 0; i < 14; i++) b.box(r() < 0.5 ? M.dark : M.armor, 2 + r() * 6, 1 + r() * 2, 3 + r() * 8, (r() - 0.5) * 36, 15.5, (r() - 0.5) * 80);
  for (const z of [-44, 44]) for (const x of [-18, 18]) b.box(M.orange, 1, 1, 1, x, 12, z);
  const g = b.build('section');
  for (const z of [-46, 46]) { const f = flare(M.glow, WARM, 26); f.position.set(0, 16, z); g.add(f); }
  return g;
}

// ------------------------------------------------------------------------------------------ supply barge (110 m)
export function buildBarge(e) {
  const M = mats(), b = new Builder(30), r = rand(77 + ((e && e.id) || 0)), ice = e && /ice/i.test(e.name || '');
  b.box(M.dark, 10, 8, 104, 0, 0, 0);                                           // spine
  b.loft(M.hull, [{ z: -55, w: 5, h: 5 }, { z: -47, w: 11, h: 9 }, { z: -40, w: 11, h: 9 }].map(q => ({ ...q, n: 14, round: 4 })));   // tow cab
  b.add(M.glass, new THREE.SphereGeometry(1, 16, 10), 0, 6, -48, 0, 0, 0, 5, 3, 5);
  for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const z = -28 + i * 17;
    if (ice) b.tube(M.armor, 9, 9, 15, sx * 14, sy * 12, z, 16); else b.box(r() < 0.5 ? M.armor : M.station, 17, 14, 15, sx * 14, sy * 11, z);
    b.box(M.dark, 1.2, 26, 1.2, sx * 14, 0, z - 8.2);
  }
  b.tube(M.dark, 7, 10, 8, 0, 0, 55, 16); b.tube(M.blue, 6.4, 6.4, 0.3, 0, 0, 59.2, 16);
  b.box(M.panel, 46, 0.3, 12, 0, 22, -20);
  const g = b.build('barge');
  for (const z of [-56, 58]) { const f = flare(M.glow, ice ? TEAL : WARM, 22); f.position.set(0, 9, z); g.add(f); }
  return g;
}

// the long hull the ark and the half-built ark share
const ARK_HULL = [{ z: -600, w: 26, h: 26 }, { z: -565, w: 68, h: 58 }, { z: -480, w: 104, h: 84 }, { z: -220, w: 120, h: 95 }, { z: 300, w: 120, h: 95 },
  { z: 470, w: 102, h: 84 }, { z: 560, w: 82, h: 70 }, { z: 600, w: 70, h: 60 }].map(q => ({ ...q, n: 28, round: 3.2 }));

// ------------------------------------------------------------------------------------------ the Ark Yard (cradle 1.4 km)
export function buildYard(e) {
  const M = mats(), b = new Builder(80), g = new THREE.Group();
  g.name = 'yard';
  // the cradle: four rails and a hoop every 170 m, open so that a hull can be walked in and out
  const W = 330, H = 320, L = 700;
  for (const [x, y] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) { b.box(M.station, 22, 22, 2 * L, x * W, y * H, 0); b.box(M.dark, 8, 8, 2 * L, x * (W - 24), y * (H - 24), 0); }
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1]]) b.box(M.station, 12, 12, 2 * L, x * W, y * H, 0);
  const lights = [];
  for (let i = 0; i <= 8; i++) {
    const z = -L + i * 175;
    b.box(M.station, 2 * W, 14, 14, 0, H, z); b.box(M.station, 2 * W, 14, 14, 0, -H, z); b.box(M.station, 14, 2 * H, 14, W, 0, z); b.box(M.station, 14, 2 * H, 14, -W, 0, z);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) b.box(M.dark, 150, 8, 8, sx * (W - 52), sy * (H - 52), z, 0, 0, sx * sy * -0.785);
        b.box(M.warm, 1.5, 1.5, 1.5, W - 8, H - 8, z); b.box(M.warm, 1.5, 1.5, 1.5, -W + 8, H - 8, z);
    if (i % 2 === 0) lights.push([W - 8, H - 10, z], [-W + 8, H - 10, z]);
    // gantry arms reaching in toward the hull
    if (i % 2) for (const x of [-1, 1]) { b.box(M.dark, 90, 4, 4, x * (W - 45), -H + 60, z); b.box(M.armor, 10, 14, 10, x * (W - 92), -H + 60, z); }
  }
  // where the riggers live: a drum and its solar wings, on the sunward rail
  b.tube(M.station, 34, 34, 230, W + 70, H - 20, -180, 24); b.tube(M.dark, 37, 37, 10, W + 70, H - 20, -180, 24); b.tube(M.dark, 37, 37, 10, W + 70, H - 20, -90, 24);
  b.box(M.station, 60, 10, 10, W + 30, H - 20, -180); b.box(M.station, 60, 10, 10, W + 30, H - 20, -100);
  for (const z of [-330, -30]) b.box(M.panel, 150, 0.6, 60, W + 130, H + 40, z, 0, 0, 0.35);
  b.tube(M.dark, 2, 2, 160, W + 70, H + 80, -180, 6, 0); b.box(M.red, 2, 2, 2, W + 70, H + 162, -180);
  const frame = b.build('cradle'); g.add(frame);
  const band = new THREE.MeshBasicMaterial({ map: windowBand('#ffd9a0', 29, 3), color: new THREE.Color(WARM).multiplyScalar(1.5), toneMapped: false, side: THREE.DoubleSide });
  band.map.repeat.set(4, 1);
  const hb = new THREE.Mesh(new THREE.CylinderGeometry(34.4, 34.4, 60, 48, 1, true), band); hb.rotation.x = Math.PI / 2; hb.position.set(W + 70, H - 20, -230); g.add(hb);
  for (const p of lights) { const f = flare(M.glow, WARM, 46); f.position.set(p[0], p[1], p[2]); g.add(f); }
  // what is in the cradle, by stage: 1 to 3 keel sections, then ribs, then a half-plated hull
  const keel = [0, 1, 2].map(i => { const k = new Builder(60); k.loft(M.hull, [{ z: -200, w: 46, h: 20 }, { z: 200, w: 46, h: 20 }].map(q => ({ ...q, n: 24, round: 2.7 })));
    for (let j = 0; j < 9; j++) { k.box(M.dark, 96, 4, 4, 0, 0, -180 + j * 45); k.box(M.dark, 4, 50, 4, 0, 0, -180 + j * 45); }
    k.box(M.dark, 14, 14, 404, 0, -28, 0);
    const m = k.build('keel' + i); m.position.set(0, -118, -400 + i * 400); g.add(m); return m; });
  const rb = new Builder(60);
  for (let i = 0; i < 15; i++) { const z = -520 + i * 74, w = i < 2 ? 70 + i * 30 : i > 12 ? 100 - (i - 12) * 15 : 118, h = w * 0.8;
    rb.add(M.dark, new THREE.TorusGeometry(1, 0.035, 6, 40), 0, 0, z, 0, 0, 0, w, h, 60); }
  for (const [x, y] of [[0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7], [1, 0], [-1, 0], [0, 1]]) rb.box(M.dark, 5, 5, 1040, x * 116, y * 93, 0);
  const ribs = rb.build('ribs'); g.add(ribs);
  const pb = new Builder(90);
  pb.loft(M.hull, ARK_HULL.filter(q => q.z <= -220).concat([{ z: -60, w: 120, h: 95, n: 28, round: 3.2 }]), false);
  const plates = pb.build('plates'); g.add(plates);
  const sparks = [0, 1, 2].map(i => { const f = flare(M.glow, 0xbfe4ff, 30); f.position.set((i - 1) * 90, 96 - Math.abs(i - 1) * 30, -40 + i * 60); g.add(f); return f; });
  g.userData.update = (en, dt, t) => {
    const st = en.stage === undefined ? 3 : en.stage;
    keel.forEach((k, i) => { k.visible = st > i && st < 5; });
    ribs.visible = st >= 3 && st < 5; plates.visible = st === 4;
    sparks.forEach((f, i) => { f.visible = st >= 1 && st < 5; f.material.opacity = Math.sin(t * (7 + i * 3) + i * 2) > 0.86 ? 1 : 0; });
  };
  return g;
}

// ------------------------------------------------------------------------------------------ an ark (1.2 km, 40,000 berths)
export function buildArk(e) {
  const M = mats(), b = new Builder(90), g = new THREE.Group(), r = rand(404);
  g.name = 'ark';
  b.loft(M.hull, ARK_HULL);
  b.add(M.dark, new THREE.SphereGeometry(1, 28, 14), 0, 0, -585, 0, 0, 0, 62, 54, 26);                 // prow shield
  for (let i = 0; i < 26; i++) { const z = -430 + r() * 860, a = r() * 6.283;                           // hull works
    b.box(r() < 0.5 ? M.dark : M.armor, 10 + r() * 30, 3 + r() * 5, 14 + r() * 50, Math.cos(a) * 117, Math.sin(a) * 92, z, 0, 0, a + Math.PI / 2); }
  b.box(M.dark, 44, 16, 760, 0, 98, 20); b.box(M.armor, 30, 8, 420, 0, 108, -60);                       // dorsal spine
  b.box(M.dark, 44, 12, 520, 0, -98, 60);
  for (const s of [-1, 1]) for (const y of [-34, -8, 18, 44]) b.box(M.warm, 0.8, 2.2, 640, s * (119.5 - Math.abs(y - 5) * 0.16), y, 40);   // berth decks, lit
  b.tube(M.dark, 3, 3, 150, 0, 180, -300, 8, 0); b.box(M.red, 3, 3, 3, 0, 256, -300);
  // armour-plate the long hull: conduits, rib bands and clutter scaled up for a 1.2 km ship
  greeble(b, M, ARK_HULL, { seed: 606, round: 3.2, scale: 3, zMin: -540, zMax: 540, conduits: 16, blocks: 160, pipes: 8, masts: 5, dishes: 4, strakes: 9, ribs: 14 });
  // stern: four ring drives, the same family as the carrier's
  const fx = new THREE.Group();
  for (const [x, y] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    const cx = x * 62, cy = y * 48;
    b.tube(M.dark, 30, 36, 60, cx, cy, 615, 24); b.ring(M.hull, 44, 9, cx, cy, 640, 40, 10);
    b.ring(M.teal, 36, 2.2, cx, cy, 648, 48, 8);
    const d = driveDisc(TEAL, 40); d.position.set(cx, cy, 650); fx.add(d);
    const pl = plume(TEAL, 38, 420); pl.position.set(cx, cy, 652); fx.add(pl);
  }
  g.add(b.build('hull')); g.add(fx);
  // two habitat rings turning opposite ways
  const band = new THREE.MeshBasicMaterial({ map: windowBand('#ffd9a0', 51, 3), color: new THREE.Color(WARM).multiplyScalar(1.5), toneMapped: false, side: THREE.DoubleSide });
  band.map.repeat.set(12, 1);
  const rings = [-170, 150].map((z, k) => { const rbld = new Builder(70);
    rbld.add(M.station, new THREE.TorusGeometry(265, 24, 10, 96), 0, 0, 0, 0, 0, 0, 1, 1, 1.5);
    rbld.add(M.dark, new THREE.TorusGeometry(265, 27, 4, 96), 0, 0, 0, 0, 0, 0, 1, 1, 0.3);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; rbld.box(M.station, 16, 150, 14, Math.sin(a) * 180, Math.cos(a) * 180, 0, 0, 0, -a); }
    const m = rbld.build('ring' + k);
    for (const rad of [289.3, 240.6]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 16, 128, 1, true), band); c.rotation.x = Math.PI / 2; m.add(c); }
    m.position.z = z; g.add(m); return m; });
  for (const s of [-1, 1]) { const np = nameplate((e && e.name ? e.name : 'Ark One').toUpperCase(), 150); np.position.set(s * 120.6, 62, -330); np.rotation.y = s * Math.PI / 2; g.add(np); }
  g.userData.update = (en, dt, t) => {
    rings[0].rotation.z = t * 0.06; rings[1].rotation.z = -t * 0.06;
    const th = en.throttle || 0;
    for (const c of fx.children) { if (c.material.uniforms) { c.material.uniforms.uPower.value = 0.1 + 0.5 * th; c.material.uniforms.uTime.value = t; c.scale.z = 0.15 + 0.85 * th; } else c.material.opacity = 0.25 + 0.5 * th; }
  };
  return g;
}

// ------------------------------------------------------------------------------------------ old navy cruiser (320 m)
// A pre-war warship kept running by her crew: a flat armoured slab with a stepped citadel, a keel blade underneath,
// four square drives in a row and turrets along the spine.
export function buildCruiser(e) {
  const M = mats(), b = new Builder(40), r = rand(909);
  // a curved armoured hull: flat deck and flanks that radius into a rounded belly, swelling amidships
  const HULL = [{ z: -160, w: 10, h: 6 }, { z: -140, w: 26, h: 10 }, { z: -128, w: 40, h: 14 }, { z: -94, w: 53, h: 17.4 }, { z: -60, w: 62, h: 20 }, { z: 0, w: 65, h: 21.4 }, { z: 60, w: 66, h: 22 }, { z: 128, w: 58, h: 20 }, { z: 150, w: 50, h: 18 }];
  b.loft(M.armor, HULL.map(q => ({ ...q, n: 24, round: 2.7 })));
  b.loft(M.dark, [{ z: -110, w: 4, h: 6, y: -9 }, { z: -70, w: 7, h: 34, y: -24 }, { z: 0, w: 8, h: 40, y: -27 }, { z: 70, w: 7, h: 38, y: -26 }, { z: 120, w: 4, h: 10, y: -12 }].map(q => ({ ...q, n: 16, round: 2.3 })));   // keel blade, knife-edged but rounded
  // citadel: three softened tiers and a bridge
  b.loft(M.hull, [{ z: -43, w: 15, h: 4, y: 12 }, { z: -34, w: 19, h: 4, y: 14 }, { z: 56, w: 19, h: 4, y: 14 }, { z: 67, w: 14, h: 4, y: 12 }].map(q => ({ ...q, n: 18, round: 2.6 })));
  b.loft(M.hull, [{ z: -11, w: 11, h: 3.5, y: 21 }, { z: 0, w: 14, h: 3.5, y: 21 }, { z: 48, w: 14, h: 3.5, y: 21 }, { z: 59, w: 10, h: 3.5, y: 21 }].map(q => ({ ...q, n: 16, round: 2.5 })));
  b.loft(M.dark, [{ z: 18, w: 8, h: 3, y: 27 }, { z: 26, w: 9, h: 3, y: 27 }, { z: 50, w: 9, h: 3, y: 27 }, { z: 56, w: 6, h: 3, y: 27 }].map(q => ({ ...q, n: 14, round: 2.4 })));
  b.box(M.glass, 16, 2.2, 0.6, 0, 28, 16.8); b.box(M.warm, 15, 0.5, 0.3, 0, 26.4, 16.7);
  b.tube(M.dark, 0.5, 0.5, 30, 6, 44, 40, 6, 0); b.tube(M.dark, 0.4, 0.4, 20, -5, 40, 46, 6, 0); b.box(M.red, 0.8, 0.8, 0.8, 6, 59.4, 40);
  // faded hull stripe and plates
  b.box(M.red, 62.6, 2.2, 5, 0, 4, -52); b.box(M.red, 62.6, 2.2, 1.4, 0, 4, -44);
  for (let i = 0; i < 26; i++) { const z = -120 + r() * 250, x = (r() - 0.5) * 50; b.box(r() < 0.5 ? M.hull : M.dark, 6 + r() * 12, 0.8, 5 + r() * 14, x, 10.6 + (Math.abs(z) > 70 ? -2.6 : 0), z); }
  // turrets: two ahead of the citadel, one aft, two under
  const turrets = [[0, 12, -92], [0, 14, -62], [0, 15, 96], [-18, -11, -40], [18, -11, 60]];
  for (const [x, y, z] of turrets) { const s = y < 0 ? -1 : 1;
    b.tube(M.dark, 7, 8, 3, x, y, z, 12, 0); b.box(M.hull, 9, 4, 11, x, y + s * 3.4, z - 1);
    b.tube(M.dark, 0.6, 0.6, 16, x - 2, y + s * 3.6, z - 13, 6); b.tube(M.dark, 0.6, 0.6, 16, x + 2, y + s * 3.6, z - 13, 6); }
  // drives
  for (const x of [-21, -7, 7, 21]) { b.box(M.dark, 12, 14, 16, x, 0, 156); b.box(M.blue, 9.5, 11, 0.4, x, 0, 164.2); }
  b.box(M.hull, 70, 3, 22, 0, 0, 140);
  // crust the hull in mechanical detail so it reads as a working warship, not a smooth shell
  greeble(b, M, HULL, { seed: 77, round: 2.7, zMin: -150, zMax: 132, conduits: 9, blocks: 120, pipes: 5, masts: 5, dishes: 3 });
  const g = b.build('cruiser');
  const np = nameplate(((e && e.name) || 'HALCYON').toUpperCase(), 54); np.position.set(33.4, 3.5, 20); np.rotation.y = Math.PI / 2; g.add(np);
  const np2 = nameplate(((e && e.name) || 'HALCYON').toUpperCase(), 54); np2.position.set(-33.4, 3.5, 20); np2.rotation.y = -Math.PI / 2; g.add(np2);
  const fl = []; for (const x of [-21, -7, 7, 21]) { const f = flare(M.glow, BLUE, 40); f.position.set(x, 0, 167); g.add(f); fl.push(f); }
  g.userData.update = (en, dt, t) => { for (const f of fl) f.material.opacity = 0.35 + 0.1 * Math.sin(t * 3 + f.position.x); };
  return g;
}

// ------------------------------------------------------------------------------------------ town-built hauler (150 m)
// What a harbour town builds when nobody sends a ship: a drum of welded tank sections round one salvaged gravity
// drive, with the people in container stacks strapped to the outside.
export function buildHauler(e) {
  const M = mats(), b = new Builder(30), r = rand(515), g = new THREE.Group();
  b.tube(M.rust2, 26, 26, 96, 0, 0, 0, 20); b.tube(M.rust, 27.2, 27.2, 6, 0, 0, -30, 20); b.tube(M.rust, 27.2, 27.2, 6, 0, 0, 22, 20);
  b.loft(M.station, [{ z: -75, w: 12, h: 10 }, { z: -62, w: 30, h: 24 }, { z: -48, w: 52, h: 52 }].map(q => ({ ...q, n: 16, round: 4 })));
  b.box(M.glass, 14, 3, 0.6, 0, 6, -70.5); b.box(M.warm, 13, 0.4, 0.3, 0, 4.2, -70.6);
  for (let k = 0; k < 10; k++) { const a = k * 0.628 + 0.2, n = 2 + Math.floor(r() * 3);
    for (let j = 0; j < n; j++) b.box([M.station, M.armor, M.rust, M.hull][Math.floor(r() * 4)], 9, 9, 22, Math.cos(a) * (31 + j * 0), Math.sin(a) * 31, -34 + j * 24 + r() * 3, 0, 0, a);
    if (r() < 0.6) b.box(M.warm, 0.3, 4, 12, Math.cos(a) * 35.7, Math.sin(a) * 35.7, -20 + r() * 40, 0, 0, a); }
  for (const a of [0.8, 2.4, 4.0, 5.5]) b.add(M.armor, new THREE.SphereGeometry(1, 16, 12), Math.cos(a) * 20, Math.sin(a) * 20, 58, 0, 0, 0, 13, 13, 13);
  b.tube(M.dark, 30, 22, 10, 0, 0, 52, 20); b.box(M.panel, 70, 0.4, 16, 0, 40, 10); b.box(M.dark, 1.4, 14, 1.4, 0, 33, 10);
  g.add(b.build('hauler-hull')); g.name = 'hauler';
  const lattice = new THREE.ShaderMaterial({ vertexShader: LATTICE_VERT, fragmentShader: LATTICE_FRAG, uniforms: { uTime: { value: 0 }, uPower: { value: 1.0 } }, side: THREE.DoubleSide, toneMapped: false });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(22, 48), lattice); disc.position.z = 57.4; g.add(disc);
  const glow = flare(M.glow, TEAL, 90); glow.position.z = 64; g.add(glow);
  const lamp = flare(M.glow, WARM, 16); lamp.position.set(0, 40, -20); g.add(lamp);
  g.userData.update = (en, dt, t) => { lattice.uniforms.uTime.value = t; lattice.uniforms.uPower.value = en.dead ? 0.15 : 0.8 + 0.25 * Math.sin(t * 1.7); glow.material.opacity = en.dead ? 0.05 : 0.4; lamp.material.opacity = Math.sin(t * 3) > 0.6 ? 0.9 : 0.15; };
  return g;
}

export const BUILDERS = { carrier: buildCarrier, interceptor: buildInterceptor, lifter: buildLifter, raider: buildRaider, station: buildStation,
  tug: buildTug, pod: buildPod, debris: buildDebris, wreck: buildWreck, buoy: buildBuoy,
  crate: buildCrate, section: buildSection, barge: buildBarge, yard: buildYard, ark: buildArk, cruiser: buildCruiser, hauler: buildHauler };

export function buildEntityMesh(kind, e) {
  const glb = getGLB(kind);
  if (glb) return glb;
  const fn = BUILDERS[kind] || BUILDERS[e && e.kind] || BUILDERS.debris;
  return fn(e);
}
