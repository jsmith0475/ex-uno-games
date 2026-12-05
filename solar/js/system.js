// The real Solar System at the game epoch (solar/docs/CONTRACT.md: Data, Model, Frames, Public API).
//
//   BODY_IDS     the 11 bodies, in state order. mars..pluto are the Horizons SYSTEM BARYCENTRES (planet + moons).
//   GM, GM_KM3   gravitational parameters, m^3/s^2 and km^3/s^2 (DE440, the contract's table).
//   realSystem   the engine's n-body system shape { ids, parents, gms, state, t: 0, frame } from Horizons row 0,
//                shifted so the barycentre of the 11 bodies is at rest at the origin.
//   REAL_DEFS    a DEFS-shaped body table (engine/js/core/systemdata.js) of the same bodies for engine buildSystem,
//                with real physical data (cited below) and osculating elements at the epoch derived from Horizons.
//   REAL_SYSTEM_DATA  { star, home: null, bodies: REAL_DEFS } for buildSystem (no sites: see SOLAR.md).
//
// Pure module: loads in the browser (no node:*). The Horizons states come from ../data/horizons_2089.js, generated
// from fixtures/hz_raw.json by tools/make_data.mjs with every value copied verbatim.
import { Vector3 } from '../../engine/js/lib/three.module.min.js';
import { Orbit } from '../../engine/js/core/orbit.js';
import { NBody } from '../../engine/js/core/nbody/integrator.js';
import { DEFS as STOCK_DEFS } from '../../engine/js/core/systemdata.js';
import { HORIZONS } from '../data/horizons_2089.js';

export { HORIZONS };

/** State order of the model. mars..pluto are system barycentres (Horizons 4..9). */
export const BODY_IDS = ['sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];

/** Model id -> key in HORIZONS.bodies. */
export const HZ_KEY = {
  sun: 'sun', mercury: 'mercury', venus: 'venus', earth: 'earth', moon: 'moon',
  mars: 'mars_bary', jupiter: 'jupiter_bary', saturn: 'saturn_bary', uranus: 'uranus_bary', neptune: 'neptune_bary',
  pluto: 'pluto_bary',
};

/** Parent of each body in the model's hierarchy: the Moon orbits the Earth, every other body the Sun. */
export const PARENT = {
  sun: null, mercury: 'sun', venus: 'sun', earth: 'sun', moon: 'earth', mars: 'sun', jupiter: 'sun', saturn: 'sun',
  uranus: 'sun', neptune: 'sun', pluto: 'sun',
};

/**
 * GM in km^3/s^2: DE440 values as published at https://ssd.jpl.nasa.gov/astro_par.html (the contract's table).
 * For mars..pluto these are the SYSTEM (barycentre) GMs, planet plus moons, matching the Horizons barycentre states.
 */
export const GM_KM3 = {
  sun: 132712440041.279419, mercury: 22031.868551, venus: 324858.592, earth: 398600.435507, moon: 4902.800118,
  mars: 42828.375816, jupiter: 126712764.1, saturn: 37940584.8418, uranus: 5794556.4, neptune: 6836527.10058,
  pluto: 975.5,
};
/** GM in m^3/s^2. */
export const GM = Object.fromEntries(Object.entries(GM_KM3).map(([k, v]) => [k, v * 1e9]));

/** The Horizons epochs: ISO dates and JD (TDB). Index 0 is the game epoch, 1..8 the comparison epochs. */
export const HZ_DATES = HORIZONS.dates.slice();
export const HZ_JD = HORIZONS.jd.slice();

// ------------------------------------------------------------------------------------------ frames
/** Ecliptic (Horizons, Z-up) -> game (engine, Y-up): (x, y, z) -> (x, z, -y), as engine initial.js / orbit.js do. */
export function eclToGame(x, y, z) { return [x, z, -y]; }
/** Game -> ecliptic: (x, y, z) -> (x, -z, y). */
export function gameToEcl(x, y, z) { return [x, -z, y]; }

/** Map a 6N state (or any list of 3-vectors, stride 3 or 6) from ecliptic to game in place-free fashion. */
function mapState(st, frame) {
  if (frame === 'ecliptic') return st;
  if (frame !== 'game') throw new Error(`solar: unknown frame '${frame}' (use 'game' or 'ecliptic')`);
  const out = new Float64Array(st.length);
  for (let o = 0; o < st.length; o += 3) {
    out[o] = st[o]; out[o + 1] = st[o + 2]; out[o + 2] = -st[o + 1];
  }
  return out;
}

/**
 * Horizons row k of a body, SI (m, m/s), barycentric as Horizons gives it (Solar System Barycentre of DE441, NOT the
 * 11-body model's barycentre), in `frame`. Returns Float64Array(6).
 */
export function horizonsState(id, k = 0, frame = 'ecliptic') {
  const key = HZ_KEY[id];
  if (!key) throw new Error(`solar: unknown body '${id}'`);
  const r = HORIZONS.bodies[key].rows[k];
  if (!r) throw new Error(`solar: no Horizons row ${k}`);
  const s = new Float64Array(6);
  for (let q = 0; q < 6; q++) s[q] = r[q + 1] * 1000;
  return mapState(s, frame);
}

/**
 * The real system at the epoch in the engine's n-body shape. State: Horizons row 0 in m and m/s, shifted so the
 * mass-weighted mean position and velocity of the 11 bodies are zero (engine NBody.toBarycentric), then mapped to
 * `frame`. The mapping is a permutation with one sign change, so the shift commutes with it exactly.
 * @returns {{ ids: string[], parents: Int32Array, gms: Float64Array, state: Float64Array, t: 0, frame: string }}
 */
export function realSystem({ frame = 'game' } = {}) {
  const n = BODY_IDS.length;
  const gms = Float64Array.from(BODY_IDS, id => GM[id]);
  const parents = Int32Array.from(BODY_IDS, id => (PARENT[id] ? BODY_IDS.indexOf(PARENT[id]) : -1));
  const raw = new Float64Array(6 * n);
  BODY_IDS.forEach((id, i) => raw.set(horizonsState(id, 0, 'ecliptic'), 6 * i));
  const state = mapState(NBody.toBarycentric(gms, raw), frame);
  return { ids: BODY_IDS.slice(), parents, gms, state, t: 0, frame };
}

// ------------------------------------------------------------------------------------------ elements
/**
 * Osculating elements of `id` relative to its parent's centre at Horizons row k, in the engine's convention
 * (orbit.js Orbit.fromElements: a in m, e, i / lan / argp in DEGREES, M0 in radians, angles of the standard Z-up
 * frame, which here is the Horizons ecliptic frame; the engine maps them to its Y-up frame itself).
 * mu = GM(parent) by default, the mu the engine's conic rails use (bodies.js: Orbit.fromElements(el, parent.gm)),
 * so Orbit.fromElements(el, GM(parent)).stateAt(0) reproduces the relative state. The derivation runs through the
 * engine's own Orbit.fromState in the game frame, then reads the angles off its perifocal basis.
 */
export function osculatingElements(id, k = 0, mu = GM[PARENT[id]]) {
  const p = PARENT[id];
  if (!p) throw new Error(`solar: '${id}' has no parent`);
  const a = horizonsState(id, k, 'game'), b = horizonsState(p, k, 'game');
  const r = new Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const v = new Vector3(a[3] - b[3], a[4] - b[4], a[5] - b[5]);
  const o = Orbit.fromState(r, v, mu, 0);
  // game (x, y, z) -> standard Z-up (x, -z, y)
  const H = gameToEcl(o.H.x, o.H.y, o.H.z), P = gameToEcl(o.P.x, o.P.y, o.P.z);
  const D = 180 / Math.PI;
  const i = Math.atan2(Math.hypot(H[0], H[1]), H[2]);
  const lan = Math.atan2(H[0], -H[1]);                       // H_std = (sin Ω sin i, -cos Ω sin i, cos i)
  const N = [Math.cos(lan), Math.sin(lan), 0];               // ascending node direction
  const HxN = [H[1] * N[2] - H[2] * N[1], H[2] * N[0] - H[0] * N[2], H[0] * N[1] - H[1] * N[0]];
  const argp = Math.atan2(P[0] * HxN[0] + P[1] * HxN[1] + P[2] * HxN[2], P[0] * N[0] + P[1] * N[1] + P[2] * N[2]);
  const wrap = x => (x < 0 ? x + 360 : x);
  return { a: o.a, e: o.e, i: i * D, lan: wrap(lan * D), argp: wrap(argp * D), M0: o.M0, mu };
}

// ------------------------------------------------------------------------------------------ physical data
// Sources (all retrieved 5 December 2026):
//  [FS]   NASA GSFC Planetary Fact Sheets, D. R. Williams, https://nssdc.gsfc.nasa.gov/planetary/factsheet/ :
//         <body>fact.html pages (sunfact, mercuryfact, venusfact, earthfact, moonfact, marsfact, jupiterfact,
//         saturnfact, uranusfact, neptunefact, plutofact). Volumetric mean radius; sidereal rotation period (h,
//         negative = retrograde); atmosphere: surface (or 1-bar) density and scale height.
//  [RING] NASA GSFC Saturnian Rings Fact Sheet, https://nssdc.gsfc.nasa.gov/planetary/factsheet/satringfact.html :
//         C ring inner edge 74,658 km, A ring outer edge 136,780 km.
//  [GM]   DE440 GMs (above).
const KM = 1000, HOUR = 3600;
/** Real physical data: mean radius (km), sidereal rotation (h), atmosphere (rho0 kg/m^3, scale height km). [FS] */
export const PHYS = {
  sun: { radiusKm: 695700, rotH: 609.12 },          // rotation: the fact sheet's adopted period at 16 deg latitude
  mercury: { radiusKm: 2439.7, rotH: 1407.6 },
  venus: { radiusKm: 6051.8, rotH: -5832.6, rho0: 65, scaleKm: 15.9, gas: 'co2' },   // "~65." kg/m^3, 92 bar
  earth: { radiusKm: 6371.0, rotH: 23.9345, rho0: 1.217, scaleKm: 8.5, gas: 'air' },
  moon: { radiusKm: 1737.4, rotH: 655.720 },        // synchronous: the engine is told 'tidal'
  mars: { radiusKm: 3389.5, rotH: 24.6229, rho0: 0.016, scaleKm: 11.0, gas: 'co2' },  // "~0.016 +/- 0.006"
  jupiter: { radiusKm: 69911, rotH: 9.9250, rho0: 0.16, scaleKm: 27, gas: 'h2he' },    // density at 1 bar
  saturn: { radiusKm: 58232, rotH: 10.656, rho0: 0.19, scaleKm: 59.5, gas: 'h2he' },
  uranus: { radiusKm: 25362, rotH: -17.24, rho0: 0.42, scaleKm: 27.7, gas: 'h2he' },
  neptune: { radiusKm: 24622, rotH: 16.11, rho0: 0.45, scaleKm: 19.7, gas: 'h2he' },  // [FS] gives 19.1 - 20.3 km: midpoint
  pluto: { radiusKm: 1188, rotH: -153.2928 },       // 1e-5 bar of N2: left out (no engine atmosphere)
};

/**
 * GAME DEFAULT: the engine's atmosphere has a top (`height`) where the exponential air stops. Earth's is the
 * Kármán line, 100 km (a convention of the FAI, not a physical edge). Every other world's top is put where its
 * exponential density falls to Earth's model density at 100 km: height = H ln(rho0 / rho_E(100 km)),
 * rho_E(100 km) = 1.217 exp(-100 / 8.5) kg/m^3. A stated rule, not a published value.
 */
export const EARTH_TOP_RHO = 1.217 * Math.exp(-100 / 8.5);
function atmoTop(ph) { return ph === PHYS.earth ? 100 * KM : Math.round(ph.scaleKm * KM * Math.log(ph.rho0 / EARTH_TOP_RHO)); }

/** Saturn's main rings, C inner to A outer edge, in Saturn MEAN radii (the engine's ring unit is def.radius). [RING] */
export const SATURN_RING = [74658 / PHYS.saturn.radiusKm, 136780 / PHYS.saturn.radiusKm];

/**
 * GAME DEFAULTS, not physical data. The engine needs, for every body, a procedural surface (bodies.js SURFACES,
 * keyed by the stock fictional bodies), a noise seed, a science multiplier, a space border, a relief range and a
 * blurb. Each real body borrows a stock surface; seed, sciMult and relief are copied from that stock body (relief
 * must bound THAT surface's terrain), spaceBorder is the stock body's spaceBorder / radius times the real radius.
 * Colours (`color`, `atmoColor`) are rendering choices, approximate, not measurements.
 */
export const GAME_DEFAULTS = {
  sun: { surface: 'helion', color: 0xfff1c8, blurb: 'The Sun.' },
  mercury: { surface: 'cindra', color: 0x8c8580, blurb: 'Mercury: the innermost planet, airless and cratered.' },
  venus: { surface: 'murk', color: 0xe3c98f, atmoColor: [0.95, 0.80, 0.50], blurb: 'Venus: 92 bar of carbon dioxide under sulphuric-acid cloud.' },
  earth: { surface: 'verda', color: 0x3f7fc8, atmoColor: [0.42, 0.66, 1.0], oxygen: true, ocean: true, blurb: 'Earth.' },
  moon: { surface: 'pell', color: 0x9a9a98, blurb: 'The Moon.' },
  mars: { surface: 'rusk', color: 0xc1440e, atmoColor: [0.86, 0.60, 0.42], blurb: 'Mars (with Phobos and Deimos, as one system barycentre).' },
  jupiter: { surface: 'thal', color: 0xd8b48a, atmoColor: [0.90, 0.80, 0.65], blurb: 'Jupiter (with its moons, as one system barycentre).' },
  saturn: { surface: 'orrin', color: 0xe3cf9a, atmoColor: [0.95, 0.86, 0.62], blurb: 'Saturn (with its moons, as one system barycentre).' },
  uranus: { surface: 'thal', color: 0x9fd8e0, atmoColor: [0.62, 0.86, 0.90], blurb: 'Uranus (with its moons, as one system barycentre).' },
  neptune: { surface: 'thal', color: 0x3f62d8, atmoColor: [0.40, 0.52, 0.95], blurb: 'Neptune (with Triton and the rest, as one system barycentre).' },
  pluto: { surface: 'quell', color: 0xcdb79e, blurb: 'Pluto (with Charon, as one system barycentre).' },
};

/**
 * GAME DEFAULT. Some borrowed surfaces build their terrain in units of the body's radius (crater sizes and depths),
 * so on the real, larger body the terrain is taller than the stock relief. Measured on 20,000 directions (lod 0,
 * cloud machine, Dec 2026): Mercury -53.1..+29.6 km, Moon -34.9..+22.3 km, Mars -39.5..+18.3 km, Pluto -24.8..+11.5 km,
 * all outside the stock relief and inside it scaled by radius / stock radius; Venus and Earth unchanged (their
 * surfaces are in metres). For those four the relief is the stock relief times radius / stock radius, so it still
 * bounds the terrain the engine draws. That terrain is NOT real topography (the real Moon spans about -9 to +11 km).
 */
const RELIEF_SCALES_WITH_RADIUS = new Set(['mercury', 'moon', 'mars', 'pluto']);

const NAMES = {
  sun: 'Sun', mercury: 'Mercury', venus: 'Venus', earth: 'Earth', moon: 'Moon', mars: 'Mars', jupiter: 'Jupiter',
  saturn: 'Saturn', uranus: 'Uranus', neptune: 'Neptune', pluto: 'Pluto',
};
const TYPES = { sun: 'star', moon: 'moon' };
const GIANTS = new Set(['jupiter', 'saturn', 'uranus', 'neptune']);

function makeDef(id) {
  const ph = PHYS[id], g = GAME_DEFAULTS[id];
  const stock = STOCK_DEFS.find(d => d.id === g.surface);
  const radius = ph.radiusKm * KM;
  const d = {
    id, name: NAMES[id], type: TYPES[id] || 'planet', parent: PARENT[id], radius, gm: GM[id],
    rotPeriod: id === 'moon' ? 'tidal' : ph.rotH * HOUR,
    color: g.color, surface: g.surface,
    // game defaults (see GAME_DEFAULTS)
    seed: stock.seed, sciMult: stock.sciMult, spaceBorder: stock.spaceBorder / stock.radius * radius, blurb: g.blurb,
  };
  if (stock.relief && !GIANTS.has(id) && id !== 'sun') {
    const k = RELIEF_SCALES_WITH_RADIUS.has(id) ? radius / stock.radius : 1;
    d.relief = [stock.relief[0] * k, stock.relief[1] * k];
  }
  if (ph.rho0 !== undefined) {
    d.atmo = [atmoTop(ph), ph.scaleKm * KM, ph.rho0];
    d.airGas = ph.gas;
    d.atmoColor = g.atmoColor;
  }
  if (g.oxygen) d.oxygen = true;
  if (g.ocean) { d.ocean = true; d.seaLevel = stock.seaLevel || 0; }   // seaLevel: the borrowed surface's (game default)
  if (GIANTS.has(id)) d.gas = true;
  if (id === 'saturn') d.ring = SATURN_RING.slice();
  if (PARENT[id]) {
    const el = osculatingElements(id, 0);
    d.orbit = [el.a, el.e, el.i, el.lan, el.argp, el.M0];
  }
  return d;
}

/**
 * DEFS-shaped table of the real bodies for engine buildSystem (bodies.js). `orbit` = osculating elements at the
 * epoch relative to the parent's centre with mu = GM(parent) (the rails' mu), so the engine's conic rails at t = 0
 * give back the Horizons relative state; away from t = 0 rails are two-body conics (no perturbations, and the
 * period uses GM(parent) alone). For the true motion use realSystem() and the n-body engine.
 * Do NOT feed REAL_DEFS to engine systemFromDefs expecting the Horizons states: convention C1 reinterprets the
 * elements as subtree-barycentre orbits with mu = GM(parent) + subtree GM.
 */
export const REAL_DEFS = BODY_IDS.map(makeDef);

/** System data (systemdata.js STOCK_SYSTEM shape) for buildSystem. No home and no sites (fictional layout). */
export const REAL_SYSTEM_DATA = { star: 'sun', home: null, bodies: REAL_DEFS };
