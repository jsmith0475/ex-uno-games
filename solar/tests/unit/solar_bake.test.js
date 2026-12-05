// Unit tests of solar/js/bake.js: bakeSolar is the engine's bakeEphemeris on the real system, with the defaults
// chosen in docs/SOLAR.md. Short spans (60 days) keep the tests fast; tools/bake_solar.mjs does the full span.
//   node --test 'solar/tests/unit/*.test.js'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EphemerisTable } from '../../../engine/js/core/nbody/ephemeris.js';
import { NBodyEphemeris } from '../../../engine/js/core/nbody/flight.js';
import { realSystem, BODY_IDS } from '../../js/system.js';
import { bakeSolar, bakedBytes, DEFAULT_H, DEFAULT_SAMPLE_DT, GAME_T1 } from '../../js/bake.js';
import { jdToT, END_JD_TDB, DAY } from '../../js/constants.js';

const SPAN = 60 * DAY;
const sys = realSystem();
const table = bakeSolar(sys, { t1: SPAN });

test('defaults and table shape', () => {
  assert.equal(DEFAULT_H, 300);
  assert.equal(DEFAULT_SAMPLE_DT, 3600);
  assert.equal(GAME_T1, jdToT(END_JD_TDB));
  assert.ok(table instanceof EphemerisTable);
  assert.deepEqual(table.ids, BODY_IDS);
  assert.deepEqual(Array.from(table.parents), Array.from(sys.parents));
  assert.deepEqual(Array.from(table.gms), Array.from(sys.gms));
  assert.equal(table.t0, 0);
  assert.equal(table.dt, 3600);
  assert.equal(table.count, SPAN / 3600 + 1);
  assert.equal(table.t1, SPAN);
  assert.equal(table.meta.h, 300);
  assert.equal(table.meta.frame, 'game');
  assert.equal(table.byteSize, bakedBytes(11, SPAN));
  assert.equal(table.stats.steps, SPAN / 300);
  assert.throws(() => table.posAt('earth', SPAN + DAY), RangeError);
});

test('sample 0 is the starting state; the barycentre stays at the origin', () => {
  for (let i = 0; i < 11; i++) {
    for (let q = 0; q < 3; q++) {
      assert.equal(table.pos[3 * i + q], sys.state[6 * i + q]);
      assert.equal(table.vel[3 * i + q], sys.state[6 * i + 3 + q]);
    }
  }
  // Momentum is conserved by every kick exactly in exact arithmetic (pairwise equal and opposite); round-off of
  // the kicks leaves ~ulp(v_sun) ~ 1e-18 m/s per step. After 60 days the barycentre may have moved by no more than
  // ~1e-9 m/s * 5e6 s; bound 1e-3 m (and the barycentre's velocity 1e-12 m/s).
  const k = table.count - 1, M = sys.gms.reduce((a, b) => a + b, 0);
  const r = [0, 0, 0], v = [0, 0, 0];
  for (let i = 0; i < 11; i++) for (let q = 0; q < 3; q++) {
    r[q] += sys.gms[i] * table.pos[(k * 11 + i) * 3 + q] / M; v[q] += sys.gms[i] * table.vel[(k * 11 + i) * 3 + q] / M;
  }
  assert.ok(Math.hypot(...r) < 1e-3, `r ${Math.hypot(...r)}`);
  assert.ok(Math.hypot(...v) < 1e-12, `v ${Math.hypot(...v)}`);
});

test('energy and angular momentum', () => {
  // Measured over the full game span (8.7 years, tools/bake_solar.mjs): |dE/E| 9.7e-16, |dL|/|L| 4.1e-16, i.e.
  // round-off. A symplectic step's energy error is bounded and ~ (h / T_moon)^6 relative to the Moon's share,
  // ~1e-25 here. Bound 1e-13: a hundred times the measured round-off.
  assert.ok(table.stats.energyDriftMax < 1e-13, `dE ${table.stats.energyDriftMax}`);
  assert.ok(table.stats.angMomDriftMax < 1e-13, `dL ${table.stats.angMomDriftMax}`);
});

test('read-back between samples (quintic Hermite) at sampleDt = 3600 s', () => {
  // A table at half the spacing on the same 300 s step grid holds the integrator's own states at the midpoints, so
  // the difference is the read-back error alone. Measured (1 year): Moon about Earth 5.0e-5 m, Mercury 3.1e-5 m,
  // Earth 6.3e-5 m: the round-off floor of barycentric coordinates (ulp of 1.5e11 m is 3e-5 m). Truncation, which
  // scales as dt^6 (measured ratio 63 per halving between 43,200 and 86,400 s), is 1.8e-4 m at 14,400 s, so ~4e-8 m
  // at 3600 s. Bound 1e-3 m (20 x the floor) and 1e-6 m/s.
  const half = bakeSolar(sys, { t1: SPAN, sampleDt: 1800 });
  for (const id of ['moon', 'mercury', 'earth', 'venus']) {
    let ep = 0, ev = 0;
    for (let k = 1; k < half.count; k += 2) {
      const t = k * half.dt;
      const p = table.posAt(id, t), q = half.posAt(id, t), v = table.velAt(id, t), w = half.velAt(id, t);
      ep = Math.max(ep, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
      ev = Math.max(ev, Math.hypot(v[0] - w[0], v[1] - w[1], v[2] - w[2]));
    }
    assert.ok(ep < 1e-3, `${id} position read-back ${ep} m`);
    assert.ok(ev < 1e-6, `${id} velocity read-back ${ev} m/s`);
  }
});

test('the same as the engine\'s runtime NBodyEphemeris({ sys }), to the bit', () => {
  const eph = new NBodyEphemeris(null, { sys, h: DEFAULT_H, sampleDt: DEFAULT_SAMPLE_DT });
  for (let k = 0; k < table.count; k += 37) {
    const t = k * table.dt;
    for (const id of ['moon', 'mercury', 'jupiter']) {
      const a = table.posAt(id, t), b = eph.posAt(id, t);
      assert.deepEqual([a[0], a[1], a[2]], [b.x, b.y, b.z], `${id} at ${t}`);
    }
  }
});

test('JSON round trip is exact', () => {
  const back = EphemerisTable.fromJSON(JSON.parse(JSON.stringify(table)));
  assert.deepEqual(back.ids, table.ids);
  for (const t of [0, 12345.6, SPAN / 2, SPAN]) {
    assert.deepEqual(back.posAt('moon', t), table.posAt('moon', t));
    assert.deepEqual(back.globalVelAt('sun', t), table.globalVelAt('sun', t));
  }
});
