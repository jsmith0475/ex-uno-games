// Independent checks of the n-body rendezvous provider (core/rendezvous_nbody.js) and the propagation behind its
// table (tools/nb_propagate.mjs, tools/make_nbody_table.mjs). Run from the repository root:
//   node --test scenarios/noah-protocol/tests/verify/nbody.test.js        (~20 s: it re-runs the propagation)
// What is checked and why the tolerances are what they are: README.md in this folder, section "n-body provider".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from './windows_ref.mjs';
import { thirdBodies, propagateOrbit, secular } from '../../tools/nb_propagate.mjs';
import { buildTable, moduleText, TABLE_PATH } from '../../tools/make_nbody_table.mjs';
import { createNbodyProvider } from '../../core/rendezvous_nbody.js';
import { createStubProvider, EARTH } from '../../core/rendezvous.js';
import { LIFT_SITES, FLEET_ORBITS } from '../../../../world/places.js';

const D = Math.PI / 180, DAY = 1440, RUN_DAY = 220;
const fmt = (x, d = 3) => Number(x).toFixed(d);
const TB = thirdBodies();
const BUILT = buildTable({ tb: TB });                                  // full model: J2 + Moon + Sun
const J2RUN = Object.fromEntries(FLEET_ORBITS.map(o => [o.id,
  propagateOrbit({ incDeg: o.incDeg, raanDeg: o.raanDeg, altKm: o.altKm, argLatDeg: 0, epochMin: 0 }, { tb: null })]));
const NB = createNbodyProvider(), STUB = createStubProvider();
// value of a sampled run at minute t (linear between 6-h samples)
const at = (run, key, t) => { const k = Math.min(run.t.length - 2, Math.floor(t / 360)), s = (t - run.t[k]) / 360; return run[key][k] * (1 - s) + run[key][k + 1] * s; };
const iAt = (run, t) => Math.round(t / 360);
const J2p = o => EARTH.J2 * (EARTH.R / (EARTH.R + o.altKm * 1000)) ** 2;

// ---------------------------------------------------------------- the data module is what the tool makes
test('n-body: core/nbody_table.js is exactly what tools/make_nbody_table.mjs produces (reproducible)', t => {
  const text = moduleText(BUILT.table);
  t.diagnostic(`${text.length} bytes; Moon/Sun bake ${BUILT.check.bakeMs} ms; bake minus Horizons on 2097-08-10: Moon ${fmt(BUILT.check.moonErrKm, 1)} km, Sun ${fmt(BUILT.check.sunErrKm, 1)} km`);
  const stored = readFileSync(TABLE_PATH, 'utf8');
  if (stored !== text) {
    // Byte-exact on the machine that made it. Elsewhere (another CPU or Node, e.g. a Mac) Math.sin/cos may differ in the
    // last bit, which moves a few samples across a rounding edge by one unit (1e-6 deg). Accept that, nothing more.
    const num = l => l.match(/-?\d+(\.\d+)?/g) || [];
    const a = stored.split('\n'), b = text.split('\n');
    assert.equal(a.length, b.length, 're-run node scenarios/noah-protocol/tools/make_nbody_table.mjs');
    let worst = 0;
    for (let i = 0; i < a.length; i++) {
      const m = a[i].match(/^\s*(dRaan|dInc|dU): \[(.*)\],$/);
      if (!m) { assert.equal(a[i], b[i], 're-run node scenarios/noah-protocol/tools/make_nbody_table.mjs'); continue; }
      const x = num(m[2]).map(Number), y = num(b[i].split('[')[1]).map(Number);
      assert.equal(x.length, y.length);
      let sx = 0, sy = 0;
      for (let k = 0; k < x.length; k++) { sx += x[k]; sy += y[k]; worst = Math.max(worst, Math.abs(sx - sy)); }
    }
    t.diagnostic(`not byte-identical here; worst sample difference ${worst} x 1e-6 deg`);
    assert.ok(worst <= 2, 're-run node scenarios/noah-protocol/tools/make_nbody_table.mjs (samples differ by more than 2e-6 deg)');
  }
  assert.ok(BUILT.check.moonErrKm < 50, 'Moon from the bake is off Horizons by more than 50 km after 221 days');
});

// ---------------------------------------------------------------- (a) Moon and Sun off: agreement with J2 theory
test('(a) J2 only: argument-of-latitude rate. The analytic rate is flown at a mean altitude equal to the orbit-averaged osculating a, up to the second-order J2 term', t => {
  for (const o of FLEET_ORBITS) {
    const r = J2RUN[o.id], a = EARTH.R + o.altKm * 1000, c2 = Math.cos(o.incDeg * D) ** 2, g = EARTH.J2 / 2 * (EARTH.R / a) ** 2;
    // Brouwer (1959) second-order secular part of dl/dt + dg/dt for e = 0, over n: (3/32) g^2 (40 - 384 c^2 + 1064 c^4).
    // Flying the first-order rate therefore needs a mean a higher by (2/3) of that, times a.
    const predicted = a * (2 / 3) * (3 / 32) * g * g * (40 - 384 * c2 + 1064 * c2 * c2);
    const k = iAt(r, RUN_DAY * DAY), drift = r.dU[k] / D;
    t.diagnostic(`${o.id}: orbit-averaged osculating a minus mean a = ${fmt(r.initResid.a, 1)} m (Brouwer 2nd order: ${fmt(predicted, 1)} m; ` +
      `1st-order size J2 R^2/a = ${fmt(EARTH.J2 * EARTH.R ** 2 / a, 0)} m); u drift vs analytic after ${RUN_DAY} d ${fmt(drift, 4)} deg`);
    assert.ok(Math.abs(r.initResid.a - predicted) < 25, 'mean altitude convention off the second-order prediction by > 25 m');
    assert.ok(Math.abs(drift) < 0.05, 'along-track drift after the calibration');
  }
});
test('(a) J2 only: node regression agrees with first-order J2 to 4 J2 (R/a)^2 relative, and with Brouwer second order to 0.1 J2 (R/a)^2', t => {
  for (const o of FLEET_ORBITS) {
    const r = J2RUN[o.id], k = iAt(r, RUN_DAY * DAY), tk = r.t[k];
    const rel = r.dRaan[k] / (secular(o).raanDot * tk);                // measured / first-order - 1
    const c2 = Math.cos(o.incDeg * D) ** 2, brouwer2 = J2p(o) * (4.75 * c2 - 1);   // (3/8) g^2 ((16) c - 76 c^3) over -3 g c
    t.diagnostic(`${o.id}: after ${RUN_DAY} d node ${fmt(r.dRaan[k] / D, 4)} deg off first-order J2 (relative ${fmt(rel * 100, 4)} % = ${fmt(rel / J2p(o), 3)} J2'); ` +
      `Brouwer 2nd order predicts ${fmt(brouwer2 / J2p(o), 3)} J2'; energy drift ${r.energyDrift.toExponential(1)}`);
    assert.ok(Math.abs(rel) < 4 * J2p(o));
    assert.ok(Math.abs(rel - brouwer2) < 0.1 * J2p(o));
  }
});
test('(a) J2 only: the node residual is second order: it halves when J2 is halved', t => {
  const o = { incDeg: 6, raanDeg: 40, altKm: 420, argLatDeg: 0, epochMin: 0 };
  const rel = sc => { const r = propagateOrbit(o, { toMin: 20 * DAY, j2Scale: sc }); const k = r.t.length - 1; return r.dRaan[k] / (secular(o, sc).raanDot * r.t[k]); };
  const r1 = rel(1), r2 = rel(0.5);
  t.diagnostic(`relative node residual: J2 x1 ${r1.toExponential(3)}, J2 x0.5 ${r2.toExponential(3)}, ratio ${fmt(r1 / r2)}`);
  assert.ok(Math.abs(r1 / r2 - 2) < 0.05);
});

// ---------------------------------------------------------------- (b) windows: n-body vs stub
const SPANS = Array.from({ length: 12 }, (_, i) => i * 20);            // 3-day spans every 20 days, 0..220
const COMBOS = FLEET_ORBITS.flatMap(o => LIFT_SITES.map(s => ({ o, s, orbit: { incDeg: o.incDeg, raanDeg: o.raanDeg, altKm: o.altKm, argLatDeg: 37, epochMin: 0 } })));
test('(b) every in-plane n-body window launches with the site in the PROPAGATED plane; one to one with brute-force crossings', t => {
  let worst = 0, worstDt = 0, n = 0, missing = 0, extra = 0;
  for (const c of COMBOS) {
    const run = BUILT.runs[c.o.id], sec = secular(c.orbit);
    const plane = m => ({ inc: c.o.incDeg * D + at(run, 'dInc', m), raan: c.o.raanDeg * D + sec.raanDot * m + at(run, 'dRaan', m) });
    for (const d0 of SPANS) {
      const from = d0 * DAY, to = from + 3 * DAY;
      const ws = NB.windows({ site: c.s, orbit: c.orbit, from, to }).filter(w => w.pass !== 'plane-change');
      for (const w of ws) {
        const p = plane(w.launch);
        worst = Math.max(worst, Math.abs(Math.asin(R.dot(R.orbitNormal(p.inc, p.raan), R.siteEci(c.s, w.launch)))) / D); n++;
        assert.ok(w.launch >= from && w.launch < to);
      }
      if (!ws.length) continue;
      const xs = R.crossings(c.s, plane, from, to, 1);
      for (const x of xs) { const w = ws.find(v => Math.abs(v.launch - x.t) < 0.5); if (!w) missing++; else worstDt = Math.max(worstDt, Math.abs(w.launch - x.t)); }
      extra += ws.length - xs.length;
    }
  }
  t.diagnostic(`${n} windows; worst site-out-of-plane at launch ${worst.toExponential(2)} deg; worst launch vs brute force ${fmt(worstDt * 60, 2)} s; missing ${missing}, extra ${extra}`);
  assert.ok(worst < 0.005); assert.ok(worstDt < 0.05); assert.equal(missing, 0); assert.equal(extra, 0);
});
test('(b) n-body vs stub: window shifts are the node difference (second-order J2 plus Moon and Sun); the lunisolar part is a fraction of a minute', t => {
  for (const o of FLEET_ORBITS) {
    const full = BUILT.runs[o.id], j2 = J2RUN[o.id], k = iAt(full, RUN_DAY * DAY);
    const dFull = full.dRaan[k] / D, dJ2 = j2.dRaan[k] / D, dLS = dFull - dJ2;
    const uLS = (full.dU[k] - j2.dU[k]) / D, iLS = (full.dInc[k] - j2.dInc[k]) / D;
    const rate = (360.9856 + Math.abs(secular(o).raanDot) * DAY / D) / DAY;      // deg/min, site angle rate
    // measured: the shift of the Kourou windows in the 3 days from day RUN_DAY
    const kourou = LIFT_SITES.find(s => s.place === 'Kourou');
    const orbit = { incDeg: o.incDeg, raanDeg: o.raanDeg, altKm: o.altKm, argLatDeg: 37, epochMin: 0 };
    const q = { site: kourou, orbit, from: RUN_DAY * DAY, to: (RUN_DAY + 3) * DAY };
    const ws = STUB.windows(q), wn = NB.windows(q);
    assert.equal(ws.length, wn.length);
    const shifts = ws.map((w, i) => wn[i].launch - w.launch), mean = shifts.reduce((a, b) => a + b, 0) / shifts.length;
    const predict = ws.map(w => at(full, 'dRaan', w.launch) / D / rate);
    t.diagnostic(`${o.id} after ${RUN_DAY} d: node n-body - stub ${fmt(dFull, 4)} deg = 2nd-order J2 ${fmt(dJ2, 4)} + Moon/Sun ${fmt(dLS, 4)}; ` +
      `predicted window shift ${fmt(dFull / rate, 2)} min (Moon/Sun part ${fmt(dLS / rate, 2)} min); Kourou windows moved ${fmt(mean, 2)} min; ` +
      `Moon/Sun also move the ship ${fmt(uLS, 3)} deg along track and tilt the plane ${fmt(iLS, 4)} deg`);
    assert.ok(Math.abs(dLS) < 0.1, 'lunisolar node change larger than expected for low orbit');
    // each window: shift = (node difference at that launch) / (site-angle rate), to 0.1 min (the rest is the
    // inclination change moving the crossing point, ~0.05 min at Kourou for Holding Low, and the 1-s rounding of gmst)
    shifts.forEach((s, i) => assert.ok(Math.abs(s - predict[i]) < 0.1, `shift ${s} vs predicted ${predict[i]}`));
  }
});
test('(b) lunisolar node drift has the size of the textbook secular rate (within a factor 2: long-period terms do not average out in 220 days)', t => {
  // Secular lunisolar node rate of a circular orbit, averaged over the satellite's and the third body's orbits
  // (the standard first-order result, e.g. Vallado, Fundamentals of Astrodynamics, lunar and solar perturbations):
  // dOmega/dt = -(3/4) (mu3 / r3^3) / n * cos i * (1 - 3/2 sin^2 i3), i3 = the third body's inclination to the equator.
  // i3 for the Moon (18.3-28.6 deg over 18.6 years) is read from the baked Moon itself; the Sun's is 23.44 deg.
  const k0 = 3 * Math.floor(TB.count / 2), p = TB.moon.p, v = TB.moon.v;
  const hx = p[k0 + 1] * v[k0 + 2] - p[k0 + 2] * v[k0 + 1], hy = p[k0 + 2] * v[k0] - p[k0] * v[k0 + 2], hz = p[k0] * v[k0 + 1] - p[k0 + 1] * v[k0];
  const iMoon = Math.acos(hz / Math.hypot(hx, hy, hz)) / D;
  t.diagnostic(`Moon's orbit in 2097 is inclined ${fmt(iMoon, 2)} deg to the equator`);
  for (const o of FLEET_ORBITS) {
    const a = EARTH.R + o.altKm * 1000, n = Math.sqrt(EARTH.mu / a ** 3), c = Math.cos(o.incDeg * D);
    const term = (gm, r3, i3) => -0.75 * gm / r3 ** 3 / n * c * (1 - 1.5 * Math.sin(i3 * D) ** 2);
    const rate = term(TB.gmMoon, 384400e3, iMoon) + term(TB.gmSun, 1.496e11, 23.44);
    const k = iAt(BUILT.runs[o.id], RUN_DAY * DAY), tk = BUILT.runs[o.id].t[k] * 60;
    const measured = (BUILT.runs[o.id].dRaan[k] - J2RUN[o.id].dRaan[k]) / tk;
    t.diagnostic(`${o.id}: Moon+Sun node rate over the run ${fmt(measured / D * 86400 * 1e4, 3)}e-4 deg/day, textbook secular ${fmt(rate / D * 86400 * 1e4, 3)}e-4 deg/day ` +
      `(the remainder: terms in the angle between the ship's node and the Moon's, period = one node cycle of the ship, ${fmt(360 / Math.abs(secular(o).raanDot * DAY / D), 0)} d)`);
    assert.ok(measured / rate > 0.5 && measured / rate < 2);
  }
});

// ---------------------------------------------------------------- (c) the propagation itself
test('(c) step halving (full model, Holding Low, the run to 14 Aug): node and phase change by less than the stated limits', t => {
  const o = FLEET_ORBITS[0], orbit = { incDeg: o.incDeg, raanDeg: o.raanDeg, altKm: o.altKm, argLatDeg: 0, epochMin: 0 };
  const a = BUILT.runs[o.id], b = propagateOrbit(orbit, { tb: TB, N: 1600, sub: 8 });
  const k = a.t.length - 1;
  const dO = (a.dRaan[k] - b.dRaan[k]) / D, dI = (a.dInc[k] - b.dInc[k]) / D, dU = (a.dU[k] - b.dU[k]) / D;
  t.diagnostic(`h ${fmt(a.h, 2)} s vs ${fmt(b.h, 2)} s: node ${dO.toExponential(2)} deg, inclination ${dI.toExponential(2)} deg, argument of latitude ${dU.toExponential(2)} deg ` +
    `(${fmt(Math.abs(dU) * D * (EARTH.R + o.altKm * 1000) / 1000, 2)} km along track) after ${fmt(a.t[k] / DAY, 0)} days`);
  assert.ok(Math.abs(dO) < 1e-3 && Math.abs(dI) < 1e-4 && Math.abs(dU) < 0.05);
});
test('(c) energy: with Moon and Sun off the field is static and the J2 energy is conserved', t => {
  for (const o of FLEET_ORBITS) {
    t.diagnostic(`${o.id}: max relative energy drift over the run ${J2RUN[o.id].energyDrift.toExponential(2)} (h = ${fmt(J2RUN[o.id].h, 2)} s)`);
    assert.ok(J2RUN[o.id].energyDrift < 1e-7);
  }
});
