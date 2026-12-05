// Targeting by iteration in n-body gravity (docs/NBODY_FLIGHT.md C1, C2): js/core/nbody/targeting.js.
// A fixed case set from a 120 km circular orbit of Verda, each started from the patched-conic plan
// (autopilot.planHohmannToMoon): Pell periapsis 100 km and 500 km, Ost periapsis 100 km, and a case that cannot be met
// (a periapsis of 50,000 km at Pell, beyond its 2,503 km sphere of influence). With the burn modelled as an impulse
// (burn: 'impulse'), every achieved periapsis is checked with a separate propagate() call from the node: the distance
// at the reported time, and that it is a minimum there. With the burn modelled as the game flies it (the default),
// the game's own executor (autopilot.executeNode through World steps) flies the refined node and the periapsis it
// reaches is held to the one promised; the stock Pell Runner case from the browser flight is reproduced too.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../../js/lib/three.module.min.js';
import { SYSTEM } from '../../js/core/bodies.js';
import { World } from '../../js/core/world.js';
import { Craft } from '../../js/core/craft.js';
import { maneuverBasis } from '../../js/core/trajectory.js';
import * as AP from '../../js/core/autopilot.js';
import { propagate, setGravityMode, gravityMode } from '../../js/core/nbody/flight.js';
import { refineNode, defaultPeriapsis, burnModel, flownBurn, DEFAULT_TOL, DEFAULT_MAX_ITER } from '../../js/core/nbody/targeting.js';
import { Vessel } from '../../js/core/vessel.js';
import { stockCrafts } from '../../js/core/craft.js';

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
function bodyCase(name, target, pe, extra = {}) {
  const { w, v } = setup();
  const plan = AP.planHohmannToMoon(w, v, target, { periapsis: Math.min(pe, 2e6) });
  assert.ok(plan, `${name}: a conic plan to start from`);
  const conicDv = { ...plan.node.dv };
  const res = refineNode(v, plan.node, target, { world: w, ut: w.ut, periapsis: pe, ...extra });
  timings.push(`${name}${extra.burn ? ' (' + extra.burn + ')' : ''}: ${res.converged ? 'converged' : 'not converged'} in ${res.iterations} iterations, miss ${res.miss.toFixed(1)} m, ` +
    `dv change ${res.dvChange.toFixed(2)} m/s, burn ${res.burn}, ${res.evaluations} propagations, ${res.ms} ms`);
  return { w, v, plan, conicDv, res };
}

/** Fly the vessel's first node with the game's executor through World steps (physics, 0.02 s frames), then find the
 *  periapsis at `target` the coast after it reaches, with the rails stepper (propagate) from the state after cut-off:
 *  the first minimum of the distance inside its sphere of influence, by golden-section search between steps. */
function flyAndCoast(w, v, target, { dt = 0.02 } = {}) {
  const ctl = AP.executeNode(w, v, { useWarp: true });
  let ign = null;
  AP.fly(w, ctl, { dt, physWarp: 0, maxSim: 4000, onStep: () => { if (ign === null && v.thrust > 0) ign = w.ut - dt; } });
  assert.ok(ctl.done && !ctl.failed, 'the executor flew the burn: ' + ctl.log.map(l => l.msg).join('; '));
  let prev = null;
  const r = propagate(v.body, v.pos.clone(), v.vel.clone(), w.ut, w.ut + 30 * 86400, { stopAt: s => { if (s.body !== target) return false; if (s.pos.dot(s.vel) >= 0) return true; prev = s; return false; } });
  assert.equal(r.body, target, `the coast after the burn reaches ${target.name}`);
  assert.ok(prev, 'inbound inside the sphere of influence before the periapsis');
  const d = t => propagate(target, prev.pos, prev.vel, prev.t, t).pos.length();
  let a = prev.t, b = r.t;
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a), e = a + g * (b - a), fc = d(c), fe = d(e);
  for (let k = 0; k < 60 && b - a > 1e-3; k++) { if (fc < fe) { b = e; e = c; fe = fc; c = b - g * (b - a); fc = d(c); } else { a = c; c = e; fc = fe; e = a + g * (b - a); fe = d(e); } }
  return { periapsis: d((a + b) / 2) - target.radius, ignition: ign, log: ctl.log.map(l => l.msg).join('; ') };
}
// How far the executor's periapsis may lie from the one refineNode promises (finite burn, 0.02 s frames). Measured:
// Pell 100 km -0.08 km, Pell 500 km -0.19 km, the stock Pell Runner at 31 km -0.12 to -0.25 km. What is left is mostly
// the executor's own latency: it switches to its burn phase on the first frame at or after the start time and opens
// the throttle on the next, so the engines light one to two frames late (0.02 to 0.04 s here); the model assumes no
// delay. These transfers move the periapsis by about 4 to 7 km per second of delay, so the bound allows ~0.1 s frames.
// The Ost case (a path the refine bent by 446 m/s) moves it by ~2,300 km per second: 0.02 s cost 46 km there, so it is
// held only to LAGGED_BOUND: the model given the delay the executor actually had (0.27 km there; 0.09 km at 2 ms
// frames).
const FLOWN_BOUND = 1000;   // m
const LAGGED_BOUND = 500;   // m

test('Pell, Ost (burn as an impulse): converges from the conic plan, and the periapsis is what an independent propagation finds', () => {
  for (const [key, name, target, pe] of [['pell100', 'Pell 100 km', pell, 100e3], ['pell500', 'Pell 500 km', pell, 500e3], ['ost100', 'Ost 100 km', ost, 100e3]]) {
    const { w, v, plan, conicDv, res } = bodyCase(name, target, pe, { burn: 'impulse' });
    assert.equal(res.burn, 'impulse');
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
  assert.deepEqual(plan.node.goal, { kind: 'vessel', target: b.id, distance: 2000 }, 'the goal is stored on the node');
  const resK = refineNode(v, plan.node, b, { world: w });
  assert.equal(resK.goal, 'kept');
  assert.deepEqual(resK.wanted, { distance: 2000 }, 'a second refine aims at the same distance');
  delete plan.node.goal;
  const res0 = refineNode(v, plan.node, b, { world: w });
  assert.equal(res0.goal, 'default');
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

test('Pell, Ost: the burn modelled as the game flies it, and the game\'s executor reaches the promised periapsis', () => {
  for (const [name, target, pe] of [['Pell 100 km', pell, 100e3], ['Pell 500 km', pell, 500e3], ['Ost 100 km', ost, 100e3]]) {
    const { w, v, plan, res } = bodyCase(name, target, pe);
    assert.equal(res.converged, true, `${name}: converged (${res.reason})`);
    assert.equal(res.burn, 'finite', `${name}: a finite burn (${res.burnNote})`);
    assert.ok(res.iterations <= DEFAULT_MAX_ITER);
    assert.ok(res.burnStart < plan.node.t && res.burnEnd > plan.node.t, `${name}: the burn straddles the node`);
    assert.ok(Math.abs((plan.node.t - res.burnStart) - AP.stagedBurnTime(v, Math.hypot(res.dv.prograde, res.dv.normal, res.dv.radial) / 2)) < 1e-6,
      `${name}: it starts when executeNode starts it`);
    // the same node as an impulse would promise something else: the burn model matters here
    const asImpulse = refineNode(v, { t: plan.node.t, dv: { ...plan.node.dv } }, target, { world: w, periapsis: pe, burn: 'impulse', maxIter: 0 });
    const snap = JSON.stringify(w.toJSON());
    const f = flyAndCoast(w, v, target);
    const diff = f.periapsis - res.achieved.periapsis;
    // the model again, from the same state, with the ignition delay the executor actually had
    const w2 = World.fromJSON(JSON.parse(snap));
    setGravityMode(SYSTEM, 'nbody', { world: w2 });
    worlds.push(w2);
    const lagged = refineNode(w2.active, w2.active.nodes[0], target, { world: w2, periapsis: pe, maxIter: 0, latency: f.ignition - res.burnStart });
    const dLag = f.periapsis - lagged.achieved.periapsis;
    timings.push(`${name}: promised ${(res.achieved.periapsis / km).toFixed(3)} km, flown by executeNode ${(f.periapsis / km).toFixed(3)} km ` +
      `(${diff >= 0 ? '+' : ''}${(diff / km).toFixed(3)} km; ${(dLag / km).toFixed(3)} km from the model given the ${(f.ignition - res.burnStart).toFixed(3)} s ignition delay); ` +
      `the same dv as an impulse promises ${Number.isFinite(asImpulse.achieved.periapsis) ? (asImpulse.achieved.periapsis / km).toFixed(1) + ' km' : 'no periapsis there'}`);
    assert.ok(Math.abs(dLag) <= LAGGED_BOUND, `${name}: flown ${f.periapsis.toFixed(0)} m vs the model with the measured delay ${lagged.achieved.periapsis.toFixed(0)} m (bound ${LAGGED_BOUND} m)`);
    if (target === ost) continue;   // see FLOWN_BOUND: this path turns 0.02 s of delay into ~46 km
    assert.ok(Math.abs(diff) <= FLOWN_BOUND, `${name}: flown ${f.periapsis.toFixed(0)} m vs promised ${res.achieved.periapsis.toFixed(0)} m (bound ${FLOWN_BOUND} m)`);
    assert.ok(!(Math.abs(asImpulse.achieved.periapsis - f.periapsis) <= 2 * FLOWN_BOUND), `${name}: the impulse model would be off by more than the bound`);
  }
});

/** The stock Pell Runner flown to an 82 km orbit of Verda by the game's ascent program, as in the browser flight
 *  (tests/e2e/nbody_flight.mjs: Ap 82.2 km x Pe 81.7 km, 3688 m/s left). Returns the world as JSON to start from. */
let runnerOrbit = null;
function pellRunnerInOrbit() {
  if (runnerOrbit) return runnerOrbit;
  const w = new World({ ut: T0 });
  setGravityMode(SYSTEM, 'nbody', { world: w });
  worlds.push(w);
  const v = w.launch(stockCrafts().find(c => c.name === 'Pell Runner'), { crew: ['Ada'] });
  const ctl = AP.ascentProgram(w, { targetAlt: 82000, useWarp: false });
  AP.fly(w, ctl, { dt: 0.02, physWarp: 0, maxSim: 3000 });
  assert.ok(ctl.done && !ctl.failed, 'ascent: ' + ctl.log.map(l => l.msg).join('; '));
  assert.ok(v.periapsis > 75e3 && v.apoapsis < 90e3, `orbit ${v.apoapsis} x ${v.periapsis}`);
  return (runnerOrbit = JSON.stringify(w.toJSON()));
}
function fromOrbit() {
  const w = World.fromJSON(JSON.parse(pellRunnerInOrbit()));
  setGravityMode(SYSTEM, 'nbody', { world: w });
  worlds.push(w);
  return { w, v: w.active };
}

test('stock Pell Runner, Verda to Pell (the browser flight): the executor reaches the periapsis the refine promised', () => {
  // before: aimed as an impulse, the node promises the conic plan's ~31 km and the flown burn reaches far higher
  {
    const { w, v } = fromOrbit();
    const plan = AP.planHohmannToMoon(w, v, pell);
    const res = refineNode(v, plan.node, pell, { world: w, burn: 'impulse' });
    assert.equal(res.converged, true, res.reason);
    const f = flyAndCoast(w, v, pell);
    timings.push(`Pell Runner, burn as an impulse: promised ${(res.achieved.periapsis / km).toFixed(3)} km, flown ${(f.periapsis / km).toFixed(3)} km (${((f.periapsis - res.achieved.periapsis) / km).toFixed(1)} km off), ${res.ms} ms`);
    assert.ok(f.periapsis - res.achieved.periapsis > 50e3, 'the impulse aim misses by tens of kilometres (the bug this fixes)');
  }
  // after: the default models the finite burn
  const { w, v } = fromOrbit();
  const plan = AP.planHohmannToMoon(w, v, pell);
  const res = refineNode(v, plan.node, pell, { world: w });
  assert.equal(res.converged, true, res.reason);
  assert.equal(res.burn, 'finite');
  assert.equal(res.goal, 'default');
  assert.ok(Math.abs(res.wanted.periapsis - plan.periapsis) < 1, 'aims at the conic plan\'s periapsis');
  const again = refineNode(v, plan.node, pell, { world: w });
  assert.equal(again.goal, 'kept');
  assert.equal(again.wanted.periapsis, res.wanted.periapsis, 'a second press keeps the goal');
  assert.equal(again.iterations, 0);
  assert.deepEqual(again.dv, res.dv);
  const fb = flownBurn(v, plan.node, { world: w });
  assert.equal(fb.burn, 'finite');
  assert.ok(Math.abs(fb.t0 - res.burnStart) < 1e-9 && Math.abs(fb.t - res.burnEnd) < 1e-9, 'flownBurn agrees with the refine');
  const f = flyAndCoast(w, v, pell);
  const diff = f.periapsis - res.achieved.periapsis;
  timings.push(`Pell Runner, finite burn: promised ${(res.achieved.periapsis / km).toFixed(3)} km, flown ${(f.periapsis / km).toFixed(3)} km (${diff >= 0 ? '+' : ''}${(diff / km).toFixed(3)} km), ` +
    `ignition ${(f.ignition - res.burnStart).toFixed(3)} s after the model's, ${res.iterations} iterations, ${res.ms} ms; second press ${again.ms} ms`);
  assert.ok(Math.abs(diff) <= FLOWN_BOUND, `flown ${f.periapsis.toFixed(0)} m vs promised ${res.achieved.periapsis.toFixed(0)} m (bound ${FLOWN_BOUND} m)`);
});

test('the goal stays: kept on the node, replaced when a new one is asked for, and a lost goal is worked out again', () => {
  const { w, v } = setup();
  const plan = AP.planHohmannToMoon(w, v, pell, { periapsis: 300e3 });
  const r1 = refineNode(v, plan.node, pell, { world: w });
  assert.equal(r1.converged, true, r1.reason);
  assert.equal(r1.goal, 'default');
  assert.deepEqual(plan.node.goal, { kind: 'body', target: 'pell', periapsis: r1.wanted.periapsis });
  const r2 = refineNode(v, plan.node, pell, { world: w });
  assert.equal(r2.goal, 'kept');
  assert.equal(r2.wanted.periapsis, r1.wanted.periapsis, 'the second press aims where the first did');
  assert.equal(r2.converged, true);
  assert.equal(r2.iterations, 0, 'already there: nothing to do');
  const r3 = refineNode(v, plan.node, pell, { world: w, periapsis: 150e3 });
  assert.equal(r3.goal, 'asked');
  assert.equal(r3.converged, true, r3.reason);
  assert.equal(plan.node.goal.periapsis, 150e3, 'a new goal replaces the old one');
  assert.equal(refineNode(v, plan.node, pell, { world: w }).wanted.periapsis, 150e3);
  // another target does not use it
  const r4 = refineNode(v, { t: plan.node.t, dv: { ...plan.node.dv }, goal: { kind: 'body', target: 'ost', periapsis: 1 } }, pell, { world: w, maxIter: 0 });
  assert.equal(r4.goal, 'default');
  // a failed refine leaves the node (and its goal) as it was
  const before = JSON.stringify(plan.node);
  const r5 = refineNode(v, plan.node, pell, { world: w, periapsis: 5e7 });
  assert.equal(r5.converged, false);
  assert.equal(JSON.stringify(plan.node), before);
  // save and load: Vessel.toJSON keeps t, dv, rem and the goal; a node with no goal works one out as a first refine would
  const v2 = Vessel.fromJSON(JSON.parse(JSON.stringify(v.toJSON())));
  assert.deepEqual(v2.nodes[0].goal, plan.node.goal, 'goal saved and restored (vessel.js)');
  const r6 = refineNode(v, { t: plan.node.t, dv: { ...plan.node.dv } }, pell, { world: w });
  assert.equal(r6.goal, 'default');
  assert.ok(Number.isFinite(r6.wanted.periapsis) && r6.wanted.periapsis > 0, 'a sensible goal, named in the result');
});

test('burn model: the executor\'s start time, the vessel\'s engines, a step that does not matter, and the impulse fallback', () => {
  const { w, v } = setup();
  const bm = burnModel(v);
  assert.ok(bm && bm.stages.length >= 1);
  for (const D of [10, 300, 875]) assert.ok(Math.abs(bm.lead(D) - AP.stagedBurnTime(v, D / 2)) < 1e-9, `lead(${D}) = stagedBurnTime(dv / 2)`);
  // the thrust programme delivers D less the executor's cut-off residual
  const prof = bm.profile(500);
  let dv = 0;
  for (const sg of prof) { const n = 20000, h = sg.dur / n; for (let i = 0; i < n; i++) dv += sg.acc((i + 0.5) * h) * h; }
  assert.ok(Math.abs(dv - (500 - 0.006)) < 1e-3, `delivered ${dv} m/s`);
  assert.ok(prof[prof.length - 1].tail, 'it ends with the throttle-down');
  // the Runge-Kutta step: 0.5 s (default) and 0.05 s give the same periapsis to a metre
  const plan = AP.planHohmannToMoon(w, v, pell, { periapsis: 100e3 });
  const a = refineNode(v, { t: plan.node.t, dv: { ...plan.node.dv } }, pell, { world: w, maxIter: 0, periapsis: 100e3 });
  const b = refineNode(v, { t: plan.node.t, dv: { ...plan.node.dv } }, pell, { world: w, maxIter: 0, periapsis: 100e3, burnStep: 0.05 });
  assert.ok(Math.abs(a.achieved.periapsis - b.achieved.periapsis) < 1, `${a.achieved.periapsis} vs ${b.achieved.periapsis}`);
  // no engine: the burn is an impulse, and the result says so
  const c = new Craft('No Engine');
  c.setRoot('pod_acorn');
  const pod = w.spawn(c, { crew: ['Cy'], body: verda, pos: new Vector3(r1, 0, 0), vel: new Vector3(0, 0, -vc), makeActive: false });
  const pp = AP.planHohmannToMoon(w, pod, pell, { periapsis: 100e3 });
  const rp = refineNode(pod, pp.node, pell, { world: w, periapsis: 100e3 });
  assert.equal(rp.burn, 'impulse');
  assert.match(rp.burnNote, /no engine/);
  assert.equal(rp.converged, true, rp.reason);
  assert.equal(rp.burnStart, pp.node.t);
});

test('timings (ms per refine on this machine)', () => {
  for (const s of timings) console.log('  ' + s);
  assert.ok(timings.length >= 4);
});
