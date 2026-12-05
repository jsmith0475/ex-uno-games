// Unit tests of solar/js/constants.js and solar/js/system.js: time, frames, data, REAL_DEFS through the engine's
// buildSystem, and the 11-body model against the 8 JPL Horizons comparison epochs.
//   node --test 'solar/tests/unit/*.test.js'      (from the folder that holds solar/ and engine/)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Vector3 } from '../../../engine/js/lib/three.module.min.js';
import { buildSystem, SYSTEM as STOCK } from '../../../engine/js/core/bodies.js';
import { NBody } from '../../../engine/js/core/nbody/integrator.js';
import { EPOCH_JD_TDB, END_JD_TDB, DAY, AU, jdToT, tToJd, dateToT, tToDate } from '../../js/constants.js';
import {
  BODY_IDS, PARENT, GM, GM_KM3, HORIZONS, HZ_JD, HZ_DATES, realSystem, horizonsState, osculatingElements,
  REAL_DEFS, REAL_SYSTEM_DATA, PHYS,
} from '../../js/system.js';

const EPS = Number.EPSILON;

// ------------------------------------------------------------------------------------------ time
test('time: epoch, end, JD <-> t, calendar dates read as TDB', () => {
  assert.equal(EPOCH_JD_TDB, 2484052.5);
  assert.equal(END_JD_TDB, 2487217.5);
  assert.equal(DAY, 86400);
  assert.equal(AU, 149597870700);
  assert.equal(jdToT(EPOCH_JD_TDB), 0);
  assert.equal(dateToT('2089-01-01'), 0);
  assert.equal(dateToT('2097-09-01'), jdToT(END_JD_TDB));
  assert.equal(dateToT('2097-08-10'), jdToT(2487195.5));
  assert.equal(dateToT('2089-01-01T12:00'), 43200);
  assert.equal(dateToT('2089-01-02T00:00:01'), 86401);
  for (let k = 0; k < HZ_DATES.length; k++) assert.equal(dateToT(HZ_DATES[k]), jdToT(HZ_JD[k]), HZ_DATES[k]);
  assert.equal(tToJd(jdToT(2486000.25)), 2486000.25);
  assert.equal(tToDate(dateToT('2093-05-06T07:08:09')), '2093-05-06T07:08:09');
  assert.throws(() => dateToT('2089-02-30'));
  assert.throws(() => dateToT('1 Jan 2089'));
});

// ------------------------------------------------------------------------------------------ data
test('data module: the generated horizons_2089.js holds the fixture exactly', () => {
  const raw = JSON.parse(readFileSync(fileURLToPath(new URL('../../fixtures/hz_raw.json', import.meta.url)), 'utf8'));
  assert.deepEqual(HORIZONS, raw);   // same doubles: every value parsed from the same text
  assert.equal(HZ_JD.length, 9);
  assert.equal(HZ_JD[0], EPOCH_JD_TDB);
});

test('ids, parents and GMs follow the contract', () => {
  const sys = realSystem();
  assert.deepEqual(sys.ids, ['sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto']);
  assert.deepEqual(sys.ids, BODY_IDS);
  assert.equal(sys.t, 0);
  assert.equal(sys.frame, 'game');
  assert.ok(sys.parents instanceof Int32Array && sys.gms instanceof Float64Array && sys.state instanceof Float64Array);
  assert.equal(sys.state.length, 66);
  const sun = 0, earth = BODY_IDS.indexOf('earth');
  BODY_IDS.forEach((id, i) => {
    assert.equal(sys.parents[i], id === 'sun' ? -1 : id === 'moon' ? earth : sun, id);
    assert.equal(PARENT[id], id === 'sun' ? null : id === 'moon' ? 'earth' : 'sun');
  });
  const contract = {
    sun: 132712440041.279419, mercury: 22031.868551, venus: 324858.592, earth: 398600.435507, moon: 4902.800118,
    mars: 42828.375816, jupiter: 126712764.1, saturn: 37940584.8418, uranus: 5794556.4, neptune: 6836527.10058, pluto: 975.5,
  };
  BODY_IDS.forEach((id, i) => {
    assert.equal(GM_KM3[id], contract[id], id);
    assert.equal(sys.gms[i], contract[id] * 1e9, id);
    assert.equal(GM[id], contract[id] * 1e9, id);
  });
});

// ------------------------------------------------------------------------------------------ frames
test('frames: game = (x, z, -y) of ecliptic, exactly', () => {
  const g = realSystem({ frame: 'game' }).state, e = realSystem({ frame: 'ecliptic' }).state;
  for (let o = 0; o < g.length; o += 3) {
    assert.equal(g[o], e[o]); assert.equal(g[o + 1], e[o + 2]); assert.equal(g[o + 2], -e[o + 1]);
  }
  // Earth's orbit normal points along +Y in the game frame (prograde = counter-clockwise seen from +Y, orbit.js)
  const i = 3, s = realSystem().state;
  const r = [s[6 * i] - s[0], s[6 * i + 1] - s[1], s[6 * i + 2] - s[2]];
  const v = [s[6 * i + 3] - s[3], s[6 * i + 4] - s[4], s[6 * i + 5] - s[5]];
  const hy = r[2] * v[0] - r[0] * v[2];
  assert.ok(hy / (Math.hypot(...r) * Math.hypot(...v)) > 0.9999, 'Earth orbit normal ~ +Y');
  assert.throws(() => realSystem({ frame: 'equatorial' }));
});

test('barycentre of the 11 bodies at rest at the origin', () => {
  // Bound from round-off: the shift subtracts the mass-weighted mean, leaving errors of a few ulps of the largest
  // mass-weighted terms. Sun: |r| ~ 5e8 m (ulp 6e-8 m); planets enter with weight <= 1e-3 and |r| <= 6e12 m (ulp
  // 1e-3 m), so the residual mean is ~1e-6 m. 1e-4 m and 1e-12 m/s allow a hundred times that.
  for (const frame of ['game', 'ecliptic']) {
    const sys = realSystem({ frame });
    const nb = new NBody(sys.gms, sys.state);
    const { r, v } = nb.barycentre();
    assert.ok(Math.hypot(...r) < 1e-4, `${frame} |r_bary| = ${Math.hypot(...r)}`);
    assert.ok(Math.hypot(...v) < 1e-12, `${frame} |v_bary| = ${Math.hypot(...v)}`);
  }
});

test('the shift keeps every relative state of Horizons row 0 (to round-off)', () => {
  // Each state moves by the same shift (~1e6 m, ~10 m/s); the difference of two shifted coordinates carries the
  // round-off of both, at most ~2 ulp of |r| <= 6e12 m, i.e. 2e-3 m. Bound 1e-2 m and 1e-9 m/s.
  const sys = realSystem({ frame: 'ecliptic' });
  BODY_IDS.forEach((id, i) => {
    if (!PARENT[id]) return;
    const j = BODY_IDS.indexOf(PARENT[id]);
    const a = horizonsState(id, 0), b = horizonsState(PARENT[id], 0);
    for (let q = 0; q < 6; q++) {
      const d = Math.abs((sys.state[6 * i + q] - sys.state[6 * j + q]) - (a[q] - b[q]));
      assert.ok(d < (q < 3 ? 1e-2 : 1e-9), `${id}[${q}] ${d}`);
    }
  });
  // and the absolute shift is small, as it should be (the 11 bodies' barycentre sits near Horizons' SSB)
  const shift = Math.hypot(...[0, 1, 2].map(q => sys.state[q] - horizonsState('sun', 0)[q]));
  assert.ok(shift < 1e6, `shift ${shift} m`);
});

// ------------------------------------------------------------------------------------------ REAL_DEFS
test('REAL_DEFS: shape, real values and the engine builds them', () => {
  assert.deepEqual(REAL_DEFS.map(d => d.id), BODY_IDS);
  const S = buildSystem(REAL_SYSTEM_DATA);
  assert.equal(S.star.id, 'sun');
  assert.equal(S.bodies.length, 11);
  const by = S.byId;
  for (const id of BODY_IDS) {
    assert.equal(by[id].gm, GM[id], id);
    assert.equal(by[id].radius, PHYS[id].radiusKm * 1000, id);
    assert.equal(by[id].parent ? by[id].parent.id : null, PARENT[id]);
  }
  assert.equal(by.earth.rotPeriod, 23.9345 * 3600);
  assert.ok(by.venus.rotPeriod < 0 && by.uranus.rotPeriod < 0 && by.pluto.rotPeriod < 0, 'retrograde rotators');
  assert.equal(by.moon.rotPeriod, by.moon.orbit.period, 'Moon tidally locked');
  assert.ok(Math.abs(by.earth.surfaceG - 9.82) < 0.005, `Earth g ${by.earth.surfaceG}`);   // GM / R_mean^2
  assert.deepEqual([by.earth.atmo.height, by.earth.atmo.scale, by.earth.atmo.rho0], [100000, 8500, 1.217]);
  assert.equal(by.mars.atmo.rho0, 0.016); assert.equal(by.venus.atmo.rho0, 65);
  assert.equal(by.mars.atmo.gas.name, 'carbon dioxide'); assert.equal(by.earth.atmo.gas.name, 'air');
  for (const id of ['jupiter', 'saturn', 'uranus', 'neptune']) assert.ok(by[id].gas && by[id].atmo, id);
  for (const id of ['mercury', 'moon', 'pluto', 'sun']) assert.equal(by[id].atmo, null, id);
  assert.ok(by.saturn.ring && Math.abs(by.saturn.ring.outer - 136780e3) < 1e-3);
  // osculating elements look like the real planets (loose: identity of the orbits, not precision)
  const el = Object.fromEntries(REAL_DEFS.filter(d => d.orbit).map(d => [d.id, d.orbit]));
  assert.ok(Math.abs(el.mercury[0] / AU - 0.387) < 0.001 && Math.abs(el.mercury[1] - 0.2056) < 0.001 && Math.abs(el.mercury[2] - 7.00) < 0.01);
  assert.ok(Math.abs(el.earth[0] / AU - 1) < 0.001 && el.earth[2] < 0.05);
  // The Moon's osculating a with the rails' mu = GM(Earth) alone is 3.87e8 m, not the mean 3.844e8 m (that uses
  // GM(Earth) + GM(Moon), and the Sun makes the osculating elements swing by about 1 %): check the identity only.
  assert.ok(el.moon[0] > 3.6e8 && el.moon[0] < 4.0e8 && Math.abs(el.moon[2] - 5.1) < 0.3, `Moon ${el.moon}`);
});

test('REAL_DEFS through buildSystem: conic rails at t = 0 give back the Horizons relative states', () => {
  // state -> elements (engine Orbit.fromState, angles read off its basis, in degrees) -> engine Orbit.fromElements
  // -> stateAt(0). Each stage is a few dozen floating-point operations with trig: the round trip is good to
  // O(100) ulp. Measured worst: 3.6e-15 relative in position (Saturn), 1e-11 m/s in velocity. Bound 1e-13 of |r|
  // and of |v|: ~450 ulp, a margin of about 30 over the measurement.
  const S = buildSystem(REAL_SYSTEM_DATA);
  for (const b of S.bodies) {
    if (!b.parent) continue;
    const a = horizonsState(b.id, 0, 'game'), p = horizonsState(b.parent.id, 0, 'game');
    const rt = [a[0] - p[0], a[1] - p[1], a[2] - p[2]], vt = [a[3] - p[3], a[4] - p[4], a[5] - p[5]];
    const r = b.posAt(0), v = b.velAt(0);
    const dr = Math.hypot(r.x - rt[0], r.y - rt[1], r.z - rt[2]) / Math.hypot(...rt);
    const dv = Math.hypot(v.x - vt[0], v.y - vt[1], v.z - vt[2]) / Math.hypot(...vt);
    assert.ok(dr < 1e-13, `${b.id} position ${dr}`);
    assert.ok(dv < 1e-13, `${b.id} velocity ${dv}`);
  }
  // the elements use the rails' mu, GM(parent)
  assert.equal(osculatingElements('moon').mu, GM.earth);
});

test('relief of the borrowed surfaces bounds the terrain the engine draws at the real radii', () => {
  // GAME DEFAULT check (system.js RELIEF_SCALES_WITH_RADIUS): 4000 directions per body at lod 0.
  const S = buildSystem(REAL_SYSTEM_DATA);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const d = new Vector3();
  for (const b of S.bodies) {
    if (!(b.minElevation || b.maxElevation)) continue;
    for (let k = 0; k < 4000; k++) {
      const z = 2 * rnd() - 1, ph = 2 * Math.PI * rnd(), rr = Math.sqrt(1 - z * z);
      const h = b.terrainHeight(d.set(rr * Math.cos(ph), z, rr * Math.sin(ph)), 0);
      assert.ok(h >= b.minElevation && h <= b.maxElevation, `${b.id}: ${h} outside [${b.minElevation}, ${b.maxElevation}]`);
    }
  }
  assert.ok(STOCK.bodies.length > 0);
});

// ------------------------------------------------------------------------------------------ against Horizons
// Measured (cloud machine, Dec 2026; engine NBody, yoshida6, h = 300 s, from realSystem()): error of the position
// relative to the parent (heliocentric for planets, geocentric for the Moon) at the 8 comparison epochs, km.
const MEASURED_KM = {
  mercury: [290.89, 504.09, 772.69, 1003.93, 1466.59, 3631.62, 3652.41, 3821.47],
  venus: [53.22, 96.59, 175.71, 278.54, 363.37, 549.71, 733.86, 789.35],
  earth: [29.65, 60.67, 122.25, 183.15, 242.93, 365.08, 489.64, 498.36],
  moon: [12.43, 24.5, 50.63, 72.73, 101.68, 145.09, 187.37, 196.4],
  mars: [6.15, 30.16, 35.3, 88.45, 69.67, 107.16, 151.49, 244.75],
  jupiter: [0.1, 0.45, 1.97, 4.79, 8.84, 18.39, 24.1, 24.52],
  saturn: [0.04, 0.16, 0.53, 0.96, 1.37, 3.54, 7.33, 8.55],
  uranus: [0.03, 0.09, 0.3, 0.53, 0.63, 0.42, 0.58, 0.81],
  neptune: [0.05, 0.19, 0.7, 1.41, 2.06, 3.57, 6.37, 7.14],
  pluto: [0.05, 0.19, 0.74, 1.61, 2.61, 4.99, 8.83, 10.12],
};

test('the 11-body model against JPL Horizons at the 8 comparison epochs', () => {
  // What the bounds are. The error is the MODEL's, not the integrator's: step halving at 2097-08-10 changes the
  // Moon by 2 cm and the planets by 2 mm or less (round-off floor), against errors of 0.8 to 3,800 km. The run is
  // deterministic, so on any IEEE-754 machine the numbers repeat to that floor. Where they come from was measured
  // (INFO, docs/SOLAR.md): adding the Sun's 1PN relativity alone cuts Mercury 3,821 -> 115 km, Venus 789 -> 5,
  // Earth 498 -> 3 and Mars 245 -> 0.4 km at 2097-08-10; adding Earth's J2 cuts the Moon 196 -> 34 km. So these
  // are the stated limits of a point-mass Newtonian model (CONTRACT.md), and this test pins them.
  // Bound per body and epoch: 1.2 x measured + 1 km. The 20 % catches a change of the model or the data (a GM, a
  // frame, an epoch, the barycentre shift) without being a re-fit; the 1 km floor covers the outer planets, whose
  // errors are under 1 km early on. The bounds are NOT to be raised to make a failure pass.
  // The angular errors (error / distance) are printed, and bounded only through the km bounds.
  const sys = realSystem({ frame: 'ecliptic' });
  const nb = new NBody(sys.gms, sys.state, 0);
  const lines = [];
  for (let k = 1; k < HZ_JD.length; k++) {
    nb.advance(jdToT(HZ_JD[k]), 300, 'yoshida6');
    let worst = { id: '', rad: 0 };
    const row = [];
    BODY_IDS.forEach((id, i) => {
      if (!PARENT[id]) return;
      const j = BODY_IDS.indexOf(PARENT[id]);
      const a = horizonsState(id, k), b = horizonsState(PARENT[id], k);
      const tr = [0, 1, 2].map(q => a[q] - b[q]);
      const err = Math.hypot(...[0, 1, 2].map(q => (nb.state[6 * i + q] - nb.state[6 * j + q]) - tr[q]));
      const rad = err / Math.hypot(...tr);
      const bound = 1.2 * MEASURED_KM[id][k - 1] + 1;
      assert.ok(err / 1000 < bound, `${HZ_DATES[k]} ${id}: ${(err / 1000).toFixed(2)} km > bound ${bound.toFixed(2)} km`);
      if (id !== 'moon' && rad > worst.rad) worst = { id, rad };
      row.push(`${id} ${(err / 1000).toFixed(1)}`);
    });
    lines.push(`${HZ_DATES[k]}: worst planet ${worst.id} ${worst.rad.toExponential(2)} rad; km: ${row.join(', ')}`);
  }
  console.log(lines.join('\n'));
});
