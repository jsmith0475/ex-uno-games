// The Noah Protocol: the n-body rendezvous provider keeps the contract of core/rendezvous.js. Node's test runner.
// The physics behind it is checked in tests/verify/nbody.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNbodyProvider, NBODY_LABEL } from '../../core/rendezvous_nbody.js';
import { createStubProvider } from '../../core/rendezvous.js';
import { LIFT_SITES, FLEET_ORBITS } from '../../../../world/places.js';
import { START_SHIPS } from '../../core/vessels.js';
import { GAME_END } from '../../core/time.js';

const P = createNbodyProvider(), S = createStubProvider();
const kourou = LIFT_SITES.find(s => s.place === 'Kourou');
const shipOrbit = sh => { const o = FLEET_ORBITS.find(x => x.id === sh.orbit); return { incDeg: o.incDeg, raanDeg: o.raanDeg, altKm: o.altKm, argLatDeg: sh.argLatDeg, epochMin: 0 }; };
const ORBITS = START_SHIPS.map(shipOrbit);

test('n-body provider: contract shape and an honest label', () => {
  assert.equal(P.id, 'nbody');
  assert.equal(P.isStub, false);
  assert.equal(P.label, NBODY_LABEL);
  assert.match(P.label, /Moon and Sun/); assert.match(P.label, /Interloper/); assert.match(P.label, /allowances/);
  for (const f of ['windows', 'landing', 'state']) assert.equal(typeof P[f], 'function');
  const st = P.state(ORBITS[0], 5000);
  for (const k of ['raanDeg', 'argLatDeg', 'nodeLonDeg']) assert.ok(Number.isFinite(st[k]));
  assert.ok(st.nodeLonDeg >= -180 && st.nodeLonDeg < 180);
});

test('n-body provider: windows sorted, inside [from, to), with the WINDOW fields and sane delta-v', () => {
  for (const site of LIFT_SITES) for (const orbit of ORBITS) for (const from of [0, 30 * 1440 + 17, 150 * 1440, GAME_END - 2 * 1440]) {
    const to = from + 3 * 1440, ws = P.windows({ site, orbit, from, to });
    assert.ok(ws.length >= 1, `${site.place}: no window in 3 days`);
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i];
      if (i) assert.ok(w.launch >= ws[i - 1].launch);
      assert.ok(w.launch >= from && w.launch < to);
      assert.ok(w.open < w.launch && w.close > w.launch && w.insert > w.launch && w.arrive > w.insert);
      assert.ok(w.waitMin >= 0 && Math.abs(w.flightMin - (w.arrive - w.launch)) < 1e-9);
      assert.ok(['ascending', 'descending', 'plane-change'].includes(w.pass));
      assert.equal(w.provider, 'nbody');
      const v = w.dv;
      assert.ok(v.ascent > 7000 && v.ascent < 10000, `ascent ${v.ascent}`);
      assert.ok(v.plane >= 0 && v.transfer > 0 && v.transfer < 1000 && v.docking >= 30);
      assert.equal(v.total, v.ascent + v.plane + v.transfer + v.docking);
    }
  }
});

test('n-body provider: dvMax filters, and windows match the stub one to one within the drift the propagation explains', () => {
  for (const orbit of ORBITS) {
    const q = { site: kourou, orbit, from: 100 * 1440, to: 103 * 1440 };
    const ws = S.windows(q), wn = P.windows(q);
    assert.equal(ws.length, wn.length);
    wn.forEach((w, i) => { assert.equal(w.pass, ws[i].pass); assert.ok(Math.abs(w.launch - ws[i].launch) < 30); });
    const cap = Math.min(...wn.map(w => w.dv.total)) + 1;
    assert.ok(P.windows({ ...q, dvMax: cap }).every(w => w.dv.total <= cap));
  }
});

test('n-body provider: landing comes after `from`, with deorbit before touchdown', () => {
  for (const orbit of ORBITS) for (const from of [0, 1234, 90 * 1440, 200 * 1440]) {
    const l = P.landing({ site: kourou, orbit, from });
    assert.ok(Number.isFinite(l.touchdown) && l.deorbit >= from && l.touchdown > l.deorbit && l.touchdown < from + 4 * 1440);
  }
});

test('n-body provider: deterministic (two providers, same answers)', () => {
  const Q = createNbodyProvider();
  for (const orbit of ORBITS) {
    const q = { site: kourou, orbit, from: 77 * 1440, to: 80 * 1440 };
    assert.deepEqual(P.windows(q), Q.windows(q));
    assert.deepEqual(P.landing(q), Q.landing(q));
    assert.deepEqual(P.state(orbit, 123456), Q.state(orbit, 123456));
  }
});

test('n-body provider: an orbit with no propagated table falls back to the stub, and says so', () => {
  const odd = { incDeg: 40, raanDeg: 10, altKm: 600, argLatDeg: 0, epochMin: 0 };
  const q = { site: kourou, orbit: odd, from: 0, to: 3 * 1440 };
  const wn = P.windows(q), ws = S.windows(q);
  assert.ok(wn.length && wn.every(w => w.provider === 'stub-j2'));
  assert.deepEqual(wn.map(w => w.launch), ws.map(w => w.launch));
  assert.equal(P.elements(odd, 100).propagated, false);
  // re-anchored on a tabled orbit: still propagated, continuous at its new epoch
  const a = ORBITS[0], st = P.state(a, 50000);
  const b = { ...a, raanDeg: st.raanDeg, argLatDeg: st.argLatDeg, epochMin: 50000 };
  assert.ok(P.elements(b, 50000).propagated && !P.elements(b, 50000).exact);
  assert.ok(Math.abs(P.state(b, 50000).raanDeg - st.raanDeg) < 1e-9);
});

test('n-body provider: cheap enough for a phone (build, and a 3-day windows() call)', t => {
  let t0 = performance.now();
  for (let i = 0; i < 20; i++) createNbodyProvider();
  const build = (performance.now() - t0) / 20;
  t0 = performance.now();
  let n = 0;
  for (let i = 0; i < 300; i++) n += P.windows({ site: kourou, orbit: ORBITS[i % 5], from: (i % 200) * 1440, to: (i % 200) * 1440 + 3 * 1440 }).length;
  const call = (performance.now() - t0) / 300;
  t.diagnostic(`build ${build.toFixed(2)} ms; windows() over 3 days ${(call * 1000).toFixed(0)} us per call (${n} windows)`);
  assert.ok(build < 50 && call < 5);
});
