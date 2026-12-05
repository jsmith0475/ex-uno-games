// Map paths in n-body gravity (js/ui/map/nbody.js) and the Lagrange point scenario (js/core/scenarios.js, D1 of
// docs/NBODY_FLIGHT.md). The map draws the integrated path from a few dozen integrator nodes per orbit, filled in
// between; these checks hold the filled-in path to the integrator itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../../js/lib/three.module.min.js';
import { SYSTEM } from '../../js/core/bodies.js';
import * as NBF from '../../js/core/nbody/flight.js';
import * as NUM from '../../js/ui/map/nbody.js';
import * as S from '../../js/core/scenarios.js';

const B = SYSTEM.byId;
const T0 = 16950;
function orbitState(b, alt, e = 0) {
  const rp = b.radius + alt, a = rp / (1 - e), sp = Math.sqrt(b.gm * (2 / rp - 1 / a));
  return { pos: new Vector3(rp, 0, 0), vel: new Vector3(0, 0, -sp) };
}
function withNBody(fn) {
  const was = NBF.gravityMode(SYSTEM);
  NBF.setGravityMode(SYSTEM, 'nbody');
  try { return fn(); } finally { NBF.setGravityMode(SYSTEM, was); }
}

test('nbody map: the mode is read from the system', () => {
  assert.equal(NUM.isNBody(SYSTEM), false);
  withNBody(() => assert.equal(NUM.isNBody(SYSTEM), true));
  assert.equal(NUM.isNBody(SYSTEM), false, 'back to conics');
});

test('nbody map: the horizon is 1.5 osculating periods, at most 60 days', () => {
  assert.equal(NUM.pathHorizon({ period: 1000 }), 1500);
  assert.equal(NUM.pathHorizon({ period: Infinity }), 60 * 86400);
  assert.equal(NUM.pathHorizon({ period: 1e9 }), 60 * 86400);
  assert.equal(NUM.pathHorizon(null), 60 * 86400);
});

test('nbody map: the drawn path between integrator nodes stays on the integrated path (circular and eccentric)', () => withNBody(() => {
  for (const e of [0, 0.5]) {
    const { pos, vel } = orbitState(B.verda, 100e3, e);
    const res = NBF.propagate(B.verda, pos, vel, T0, T0 + 6 * 3600, { samples: 4000 });
    const ch = NUM.curvesFromSamples(res.samples, res.endType);
    assert.equal(ch.length, 1);
    const c = ch[0];
    assert.ok(c.num && c.body === B.verda && c.A0 === T0, 'a numeric curve about Verda');
    assert.ok(c.ts.length > res.samples.length * 3 && c.ts.length <= NUM.MAX_POINTS, `filled in: ${res.samples.length} nodes → ${c.ts.length} points`);
    let worst = 0;
    for (let i = 1; i < 24; i++) {
      const t = T0 + i * 811.7;
      const ref = NBF.propagate(B.verda, pos, vel, T0, t);
      const q = NUM.numPoint(c, t, [0, 0, 0]);
      worst = Math.max(worst, Math.hypot(q[0] - ref.pos.x, q[1] - ref.pos.y, q[2] - ref.pos.z));
      const st = NUM.numState(c, t);
      assert.ok(st.v.distanceTo(ref.vel) < 0.05, `e ${e}: velocity at ${t} off by ${st.v.distanceTo(ref.vel).toFixed(4)} m/s`);
    }
    assert.ok(worst < 5, `e ${e}: worst position error ${worst.toFixed(3)} m`);
    assert.ok(NUM.stateMatches(c, T0 + 1000, NBF.propagate(B.verda, pos, vel, T0, T0 + 1000).pos, NBF.propagate(B.verda, pos, vel, T0, T0 + 1000).vel), 'the cache check accepts a state on the path');
    assert.ok(!NUM.stateMatches(c, T0 + 1000, new Vector3(1e7, 0, 0), new Vector3()), 'and refuses one off it');
    const aps = NUM.numApsides(c, T0);
    if (e === 0) assert.ok(!aps.ap || aps.ap.r - aps.pe.r < 100, 'a round orbit: the high and low points are within metres');
    else {
      assert.ok(Math.abs(aps.pe.r - (B.verda.radius + 100e3)) < 2000, 'periapsis radius ' + aps.pe.r);
      assert.ok(Math.abs(aps.ap.r - (B.verda.radius + 100e3) * 3) < 5000, 'apoapsis radius ' + aps.ap.r);
    }
  }
}));

test('nbody map: a path that changes body becomes one curve per body, marked exit / enter', () => withNBody(() => {
  const mk = (t, body, x) => ({ t, body, pos: new Vector3(x, 0, 0), vel: new Vector3(0, 0, -10) });
  const samples = [mk(0, B.verda, 1e7), mk(10, B.verda, 1.1e7), mk(10, B.pell, 5e5), mk(20, B.pell, 4e5), mk(20, B.verda, 1.2e7), mk(30, B.verda, 1.3e7)];
  const ch = NUM.curvesFromSamples(samples, 'impact');
  assert.deepEqual(ch.map(c => [c.body.id, c.patch.endType, c.patch.nextBody && c.patch.nextBody.id, c.A0, c.A1]),
    [['verda', 'enter', 'pell', 0, 10], ['pell', 'exit', 'verda', 10, 20], ['verda', 'impact', null, 20, 30]]);
}));

test('nbody map: a maneuver preview is integrated from the node with the burn as an impulse', () => withNBody(() => {
  const { pos, vel } = orbitState(B.verda, 100e3);
  const res = NUM.nodePath(B.verda, pos, vel, { prograde: 100, normal: 0, radial: 0 }, T0);
  const c = res.chain[0];
  assert.ok(c && c.num);
  const v0 = NUM.numState(c, T0).v;
  assert.ok(Math.abs(v0.length() - vel.length() - 100) < 0.01, 'the burn is in the first state');
  const aps = NUM.numApsides(c, T0);
  assert.ok(aps.ap && aps.ap.r - B.verda.radius > 200e3, 'a prograde burn raises the far side: Ap ' + ((aps.ap.r - B.verda.radius) / 1e3).toFixed(0) + ' km');
}));

test('Lagrange Point (D1): the probe starts by L4 of the pair, in n-body gravity, stays near it, and conic scenarios put the system back', () => {
  const g = S.buildScenario('lagrange-point');
  assert.equal(NBF.gravityMode(SYSTEM), 'nbody');
  assert.equal(g.career.gravity, 'nbody');
  assert.equal(S.scenarioDef('lagrange-point').gravity, 'nbody');
  const v = g.vessel, w = g.world, pair = S.LAGRANGE_PAIR, sec = B[pair.secondary];
  assert.equal(v.name, 'Tadpole');
  assert.equal(v.body.id, pair.primary);
  const deg = S.angleFromL4(v, w.ut) * 180 / Math.PI;
  assert.ok(Math.abs(deg - S.L4_OFFSET.lead * 180 / Math.PI) < 0.01, 'starts ' + deg.toFixed(3) + ' degrees from L4');
  const ahead = sec.posAt(w.ut, new Vector3());
  const lead = Math.acos(ahead.dot(v.pos) / (ahead.length() * v.pos.length())) * 180 / Math.PI;
  assert.ok(Math.abs(lead - 61.5) < 0.01, `${lead.toFixed(3)} degrees ahead of ${sec.name}`);
  assert.ok(new Vector3().crossVectors(ahead, v.pos).dot(new Vector3().crossVectors(ahead, sec.velAt(w.ut, new Vector3()))) > 0, 'ahead, not behind');
  // the drift over five orbits of the pair stays small (a tadpole loop round the point)
  const P = sec.orbit.period;
  const res = NBF.propagate(v.body, v.pos, v.vel, w.ut, w.ut + 5 * P, { samples: 300 });
  assert.equal(res.endType, null);
  let worst = 0;
  for (const s of res.samples) {
    const p = S.l4State(pair, s.t).pos;
    worst = Math.max(worst, Math.acos(Math.min(1, p.dot(s.pos) / (p.length() * s.pos.length()))) * 180 / Math.PI);
  }
  assert.ok(worst < 10, 'within ' + worst.toFixed(2) + ' degrees of L4 for five orbits');
  assert.deepEqual(S.checkScenario(g.career, w), [], 'no objective met at the start');
  S.buildScenario('morning-orbit');
  assert.equal(NBF.gravityMode(SYSTEM), 'conic', 'a conic scenario puts the shared system back');
});
