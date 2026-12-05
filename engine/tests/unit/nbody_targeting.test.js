// Targeting by iteration in n-body gravity (docs/NBODY_FLIGHT.md C1, C2): js/core/nbody/targeting.js.
// A fixed case set from a 120 km circular orbit of Verda, each started from the patched-conic plan
// (autopilot.planHohmannToMoon): Pell periapsis 100 km and 500 km, Ost periapsis 100 km, and a case that cannot be met
// (a periapsis of 50,000 km at Pell, beyond its 2,503 km sphere of influence). Every achieved periapsis is checked
// with a separate propagate() call from the node: the distance at the reported time, and that it is a minimum there.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../../js/lib/three.module.min.js';
import { SYSTEM } from '../../js/core/bodies.js';
import { World } from '../../js/core/world.js';
import { Craft } from '../../js/core/craft.js';
import { maneuverBasis } from '../../js/core/trajectory.js';
import * as AP from '../../js/core/autopilot.js';
import { propagate, setGravityMode, gravityMode } from '../../js/core/nbody/flight.js';
import { refineNode, defaultPeriapsis, DEFAULT_TOL, DEFAULT_MAX_ITER } from '../../js/core/nbody/targeting.js';

const T0 = 5000, km = 1000;
const verda = SYSTEM.byId.verda, pell = SYSTEM.byId.pell, ost = SYSTEM.byId.ost;
const r1 = verda.radius + 120e3, vc = Math.sqrt(verda.gm / r1);
// Newton iterations the fixed cases are held to (measured: Pell 2 and 1, Ost 5); the contract's cap is 12
const ITER_LIMIT = { pell100: 4, pell500: 4, ost100: 8 };

function ship() {
  const c = new Craft('Targeting Test');
  const [pod] = c.setRoot('pod_acorn');
  const t = c.attachStack('tank_m400', pod.id, 'bottom')[0];
  c.attachStack('eng_sparrow', t.id, 'bottom');
  c.autoStage();
  return c;
}

const worlds = [];
/** A world in n-body mode at T0 with a vessel in a 120 km circular orbit of Verda (put back to conic in after()). */
function setup() {
  const w = new World({ ut: T0 });
  setGravityMode(SYSTEM, 'nbody', { world: w });
  worlds.push(w);
  const v = w.spawn(ship(), { crew: ['Ada'], body: verda, pos: new Vector3(r1, 0, 0), vel: new Vector3(0, 0, -vc) });
  return { w, v };
}
after(() => { for (const w of worlds) setGravityMode(SYSTEM, 'conic', { world: w }); });

/** Independent check of a refined node: the vessel's state at the node by propagate() from its state now, the burn as
 *  an impulse in the node basis, then propagate() to the reported periapsis time and 60 s either side. */
function flyNode(w, v, node, t) {
  const pre = propagate(v.body, v.pos.clone(), v.vel.clone(), w.ut, node.t);
  const b = maneuverBasis(pre.pos, pre.vel);
  const vel = pre.vel.clone().addScaledVector(b.prograde, node.dv.prograde).addScaledVector(b.normal, node.dv.normal).addScaledVector(b.radial, node.dv.radial);
  const at = tt => propagate(pre.body, pre.pos, vel, node.t, tt);
  return { at: at(t), before: at(t - 60), after: at(t + 60) };
}

const timings = [];
function bodyCase(name, target, pe) {
  const { w, v } = setup();
  const plan = AP.planHohmannToMoon(w, v, target, { periapsis: Math.min(pe, 2e6) });
  assert.ok(plan, `${name}: a conic plan to start from`);
  const conicDv = { ...plan.node.dv };
  const res = refineNode(v, plan.node, target, { world: w, ut: w.ut, periapsis: pe });
  timings.push(`${name}: ${res.converged ? 'converged' : 'not converged'} in ${res.iterations} iterations, miss ${res.miss.toFixed(1)} m, ` +
    `dv change ${res.dvChange.toFixed(2)} m/s, ${res.evaluations} propagations, ${res.ms} ms`);
  return { w, v, plan, conicDv, res };
}

test('Pell, Ost: converges from the conic plan, and the periapsis is what an independent propagation finds', () => {
  for (const [key, name, target, pe] of [['pell100', 'Pell 100 km', pell, 100e3], ['pell500', 'Pell 500 km', pell, 500e3], ['ost100', 'Ost 100 km', ost, 100e3]]) {
    const { w, v, plan, conicDv, res } = bodyCase(name, target, pe);
    assert.equal(res.converged, true, `${name}: converged (${res.reason})`);
    assert.equal(res.reason, null);
    assert.ok(res.iterations >= 1 && res.iterations <= ITER_LIMIT[key], `${name}: ${res.iterations} iterations (at most ${ITER_LIMIT[key]})`);
    assert.ok(res.miss <= DEFAULT_TOL, `${name}: miss ${res.miss} m within the 1 km tolerance`);
    assert.deepEqual(res.wanted, { periapsis: pe });
    assert.ok(Math.abs(Math.abs(res.achieved.periapsis - pe) - res.miss) < 1e-6, `${name}: miss = |achieved - wanted|`);
    // the node now carries the refined burn, and only the burn changed
    assert.deepEqual(plan.node.dv, res.dv);
    assert.notDeepEqual(plan.node.dv, conicDv);
    // independent propagation: at the reported time the path is inside the target's sphere of influence, at the
    // claimed periapsis (to 1 m), and 60 s either side it is farther away (a periapsis, not just a point)
    const f = flyNode(w, v, plan.node, res.achieved.t);
    assert.equal(f.at.body, target, `${name}: inside ${target.name}'s SOI at periapsis`);
    const alt = f.at.pos.length() - target.radius;
    assert.ok(Math.abs(alt - res.achieved.periapsis) < 1, `${name}: independent periapsis ${alt.toFixed(2)} m vs claimed ${res.achieved.periapsis.toFixed(2)} m`);
    assert.ok(Math.abs(alt - pe) <= res.miss + 1, `${name}: independent miss ${Math.abs(alt - pe).toFixed(2)} m vs claimed ${res.miss.toFixed(2)} m`);
    assert.ok(f.before.pos.length() > f.at.pos.length() && f.after.pos.length() > f.at.pos.length(), `${name}: a minimum of the distance`);
  }
});

test('a periapsis beyond the sphere of influence is reported as not met, with the reason, and the node is unchanged', () => {
  const { plan, conicDv, res } = bodyCase('Pell 50,000 km (impossible)', pell, 5e7);
  assert.equal(res.converged, false);
  assert.match(res.reason, /^target unreachable: .*sphere of influence/);
  assert.equal(res.iterations, 0);
  assert.ok(Number.isFinite(res.miss) && res.miss > 4e7, `miss ${res.miss} m is reported`);
  assert.equal(res.achieved.encounter, true);
  assert.deepEqual(plan.node.dv, conicDv, 'the conic plan is left as it was');
});

test('out of iterations: not converged, says so, and the node keeps its conic burn', () => {
  const { w, v } = setup();
  const plan = AP.planHohmannToMoon(w, v, ost, { periapsis: 100e3 });
  const conicDv = { ...plan.node.dv };
  const res = refineNode(v, plan.node, ost, { world: w, periapsis: 100e3, maxIter: 1 });
  assert.equal(res.converged, false);
  assert.equal(res.iterations, 1);
  assert.ok(/max iterations \(1\)|no encounter with Ost after 1 iterations/.test(res.reason), res.reason);
  assert.ok(res.miss > DEFAULT_TOL, `the miss left (${res.miss} m) is above the tolerance`);
  assert.deepEqual(plan.node.dv, conicDv);
  assert.notDeepEqual(res.dv, conicDv, 'the best attempt is reported in res.dv');
});

test('defaults: the conic plan\'s periapsis when it meets the target, else 100 km; 12 iterations; 1 km', () => {
  assert.equal(DEFAULT_MAX_ITER, 12);
  assert.equal(DEFAULT_TOL, 1000);
  assert.equal(defaultPeriapsis(pell, 250e3), 250e3);
  assert.equal(defaultPeriapsis(pell, null), 100e3);
  assert.equal(defaultPeriapsis(pell, -5e3), 100e3, 'a conic plan through the surface is not a sensible aim');
  assert.equal(defaultPeriapsis(pell, 3e6), 100e3, 'nor one beyond the sphere of influence');
  assert.equal(defaultPeriapsis(verda, null), Math.max(100e3, verda.atmo.height + 20e3));
  const { w, v } = setup();
  const plan = AP.planHohmannToMoon(w, v, pell, { periapsis: 300e3 });
  const res = refineNode(v, plan.node, pell, { world: w });
  assert.ok(Math.abs(res.wanted.periapsis - plan.periapsis) < 1, `aims at the conic plan's ${(plan.periapsis / km).toFixed(1)} km`);
  assert.equal(res.converged, true, res.reason);
});

test('a vessel target: closest approach distance', () => {
  const r2 = verda.radius + 400e3, vc2 = Math.sqrt(verda.gm / r2), th = 0.9;
  const { w, v } = setup();
  const b = w.spawn(ship(), { crew: ['Bo'], body: verda, pos: new Vector3(r2 * Math.cos(th), 0, -r2 * Math.sin(th)), vel: new Vector3(-vc2 * Math.sin(th), 0, -vc2 * Math.cos(th)) });
  const plan = AP.planRendezvous(w, v, b);
  assert.ok(plan, 'a conic rendezvous plan');
  const res = refineNode(v, plan.node, b, { world: w, distance: 2000 });
  timings.push(`vessel, 2 km closest approach: ${res.converged ? 'converged' : 'not converged'} in ${res.iterations} iterations, miss ${res.miss.toFixed(1)} m, ${res.ms} ms`);
  assert.equal(res.converged, true, res.reason);
  assert.ok(res.iterations <= 4, `${res.iterations} iterations`);
  assert.ok(Math.abs(res.achieved.distance - 2000) <= DEFAULT_TOL);
  const res0 = refineNode(v, plan.node, b, { world: w });
  assert.deepEqual(res0.wanted, { distance: 0 }, 'default: meet it');
  assert.equal(res0.converged, true, res0.reason);
});

test('refuses honestly: conic gravity, a node in the past, no target', () => {
  const { w, v } = setup();
  const node = v.addNode(w.ut + 600, { prograde: 10 });
  assert.match(refineNode(v, node, null, { world: w }).reason, /no target/);
  assert.match(refineNode(v, { t: w.ut - 1, dv: { prograde: 1, normal: 0, radial: 0 } }, pell, { world: w }).reason, /node is in the past/);
  setGravityMode(SYSTEM, 'conic', { world: w });
  try {
    assert.equal(gravityMode(SYSTEM), 'conic');
    const res = refineNode(v, node, pell, { world: w });
    assert.equal(res.converged, false);
    assert.match(res.reason, /n-body gravity is off/);
    assert.deepEqual(node.dv, { prograde: 10, normal: 0, radial: 0 });
  } finally { setGravityMode(SYSTEM, 'nbody', { world: w }); }
});

test('timings (ms per refine on this machine)', () => {
  for (const s of timings) console.log('  ' + s);
  assert.ok(timings.length >= 4);
});
