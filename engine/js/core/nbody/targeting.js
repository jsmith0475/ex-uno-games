// Starwright — targeting by iteration in n-body gravity (docs/NBODY_FLIGHT.md, C1 and C2). Pure simulation: no DOM.
//
// "Refine node" corrects a maneuver node so that the NUMERIC path (the same stepper the rails and the map use, via
// propagate() in flight.js) meets a target, starting from the node as it is (normally a patched-conic plan).
//
//   refineNode(vessel, node, target, { world, ut, periapsis, distance, maxIter = 12, tol = 1000, horizon, log,
//                                      burn, burnStep })
//     -> { converged, iterations, miss, reason, achieved, wanted, goal, dv, dvChange, burn, burnNote, burnStart,
//          burnEnd, evaluations, ms }
//
//   world    the World (its n-body trajectory provider gives the vessel's rails path); ut defaults to world.ut.
//   horizon  seconds searched after the node: Body, the target's period about its parent within [2 d, 60 d];
//            Vessel, two osculating periods after the burn within [1 d, 30 d].
//   log      optional (entry) => void, called after each iteration (debugging).
//   burn     'impulse' to model the burn as an impulse at node.t; otherwise it is modelled as executeNode will fly it
//            (see "finite burn" below) whenever the vessel has engines that can give it.
//   burnStep Runge-Kutta step during the burn, s (default BURN_STEP; for checks).
//   latency  s from the start time executeNode computes to the first thrust (default 0). The executor switches to its
//            burn phase on the first frame at or after the start time and opens the throttle on the next, so in the
//            game the engines light one to two frames late; a check that knows the delay it measured can pass it.
//
// Target
//   a Body    aim at a periapsis ALTITUDE `periapsis` (m above the body's mean radius) on the first pass through its
//             sphere of influence. Default (see defaultPeriapsis): the periapsis the node's conic plan promises at that
//             body, when the conic plan meets it above its air and terrain; otherwise 100 km above the surface, or 20 km
//             above the top of the atmosphere if that is higher.
//   a Vessel  aim at a closest-approach DISTANCE `distance` (m between the two centres of mass; default 0).
// The goal is kept: a refine that converges stores it on the node, node.goal = { kind: 'body' | 'vessel', target: id,
// periapsis | distance }, and a later refine of the same node at the same target aims at it again unless the caller
// passes a new periapsis / distance (result.goal says which: 'asked', 'kept' or 'default'). Vessel.toJSON saves
// node.goal, so a loaded node keeps its aim; a node without one works it out as a first refine would (from the node's
// conic plan), and result.wanted, which the map's message names, shows what was aimed at.
//
// Method
//   The state at the node is integrated once (the rails path of the vessel from `ut`, earlier nodes applied as
//   impulses). Each evaluation flies the burn dv = { prograde, normal, radial } (basis of trajectory.maneuverBasis,
//   in the frame of the body the vessel is in at the node) as executeNode will (a finite burn: see below; result.burn
//   'finite'), or, when the vessel has no engine that can give it, applies it as an impulse at node.t (result.burn
//   'impulse', result.burnNote says why), and propagates the coast after it:
//   - Body target whose path passes well inside its sphere of influence ("phase B"): to the first periapsis there,
//     found on the path itself (Newton on the time, propagating from the last node before it). Unknown: the scalar
//     error f = periapsis altitude - wanted. One constraint, three unknowns: the minimum-norm Newton step
//     d = -f g / |g|^2, g the forward-difference gradient over the three dv components (step 1 cm/s).
//   - Body target not met yet, or met only near the edge of its sphere of influence ("phase A"), and Vessel targets:
//     the closest approach on the sampled path (relative states, cubic Hermite between steps, golden-section search).
//     Unknown: the relative position there, aimed at the point at distance D (target radius + wanted altitude, or the
//     wanted distance) along its present direction, counted only across the relative velocity (B-plane style: the
//     time of closest approach is left free). The Jacobian (forward differences, 5 cm/s) then has rank 2, and the
//     step is its minimum-norm (Levenberg-Marquardt) solution.
//   Every step is damped: its size is capped (max(25 m/s, 30 % of |dv|)), then halved (up to 5 times) until the miss
//   shrinks. At most maxIter Newton steps ("iterations"; 0 when the node already meets the target). Only dv changes
//   (and node.goal is set); node.t stays where the plan put it, and the burn starts before it as executeNode starts it.
//
// Report (C2)
//   converged   true only when the miss left is within tol on the numeric path; reason is then null.
//   iterations  Newton steps taken.
//   miss        |achieved - wanted| in metres on the numeric path, for the best dv found (NaN when nothing was found).
//               For a Body target that is not met (phase A) it is the closest-approach distance minus D: no periapsis.
//   reason      why it did not converge: 'n-body gravity is off', 'node is in the past', 'node burn already started',
//               'vessel does not reach the node', 'target unreachable: ...' (periapsis beyond the target's sphere
//               of influence or below its surface), 'no encounter with <body> ...', 'diverged: ...',
//               'max iterations (k) reached'.
//   achieved    Body: { encounter: true, periapsis (alt m), radius, t } in phase B, else { encounter, distance, t }
//               (closest approach to the centre); Vessel: { distance, t }. For the best dv found.
//   wanted      { periapsis } or { distance }.
//   dv          the best dv found ({ prograde, normal, radial }); written to node.dv (and the goal to node.goal) ONLY
//               when converged. When it does not converge the node is left exactly as it was (the conic plan), and
//               `dv` says what was tried.
//   dvChange    |dv - the node's dv at the start| (m/s): what the correction costs.
//   burn        'finite' or 'impulse' (burnNote: why an impulse); burnStart, burnEnd: ignition and cut-off times of
//               the best dv found as modelled (both node.t for an impulse).
//   goal        where `wanted` came from: 'asked', 'kept' (node.goal) or 'default'.
//   evaluations number of propagate() calls; ms the wall-clock time of the call.
//
// Tolerance: tol defaults to 1 km (periapsis altitude, or closest-approach distance).
import { Vector3 } from '../../lib/three.module.min.js';
import { Orbit } from '../orbit.js';
import { maneuverBasis, predictPatches, applyManeuver } from '../trajectory.js';
import { propagate, gravityMode } from './flight.js';
import { gravityFor } from '../gravity.js';

export const DEFAULT_TOL = 1000;          // m
export const DEFAULT_MAX_ITER = 12;
const FD_STEP = 0.01;                     // m/s, forward-difference step on each dv component (periapsis)
const FD_STEP_A = 0.05;                   // m/s, the same for closest approach (Hermite-interpolated: a larger step)
const MAX_HALVINGS = 5;
const DAY = 86400;
const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

const isBody = t => !!t && typeof t.globalPosAt === 'function' && Number.isFinite(t.radius) && !t.nodes;
const isVessel = t => !!t && Array.isArray(t.nodes) && !!t.body;
const dvOf = d => ({ prograde: +(d && d.prograde) || 0, normal: +(d && d.normal) || 0, radial: +(d && d.radial) || 0 });
const dvArr = d => [d.prograde, d.normal, d.radial];
const arrDv = a => ({ prograde: a[0], normal: a[1], radial: a[2] });
const km = m => (m / 1000).toLocaleString('en-US', { maximumFractionDigits: m < 1e5 ? 1 : 0 });

// ------------------------------------------------------------------------------------------------ finite burn
// The burn as js/core/autopilot.js executeNode flies it (kept in step with it; tests/unit/nbody_targeting.test.js flies
// the executor after a refine and checks the periapsis it reaches):
//   start     node.t - stagedBurnTime(vessel, |dv| / 2): half the delta-v before the node (at once if that is past).
//   direction the node's dv in the maneuver basis of the CONIC state at node.t, as Vessel.burnVector computes it when
//             the engines first fire (Kepler from the state at ignition, about the body the vessel is in); fixed in
//             inertial space from then on (node.rem only shrinks along itself while SAS holds 'maneuver').
//   thrust    full throttle, stage by stage (vessel.stageInfo: thrust, exhaust velocity, mass at each stage's start:
//             the figures stagedBurnTime uses), until the delta-v left is under 0.7 s of full thrust; then throttle =
//             left / (0.7 s * thrust / mass), so the acceleration is left / 0.7 s and what is left decays as
//             exp(-t / 0.7 s); cut-off when less than 0.006 m/s is left (executeNode's default tolerance).
// Powered flight is integrated with the system's gravity model (central pull plus, in n-body mode, the tidal pull of
// every other body: what Vessel.simulate feels) by classical Runge-Kutta 4 with a fixed number of steps per segment
// (about BURN_STEP s each, fixed per refine so the result is a smooth function of dv), in the frame of the body the
// vessel is in at ignition. The coast after cut-off goes through propagate(), like the impulse.
export const EXEC_TOL = 0.006;            // m/s, executeNode's default cut-off
export const EXEC_TAIL = 0.7;             // s, executeNode's throttle-down constant (throttle = left / (acc * 0.7))
export const BURN_STEP = 0.5;             // s, Runge-Kutta step during the burn (see the test: 0.5 s vs 0.05 s agree to mm)

/** Full-throttle seconds for `dv` across stages `S` ([{ F, ve, m0, dv }]); stagedBurnTime's formula. */
function stagedTime(S, dv) {
  let left = Math.abs(dv), t = 0;
  for (const s of S) {
    const use = Math.min(left, s.dv);
    t += s.m0 * s.ve / s.F * (1 - Math.exp(-use / s.ve));
    left -= use;
    if (left <= 1e-6) break;
  }
  return left > 1 ? Infinity : t;
}

/**
 * The vessel's engines as the executor will burn them: null when it has none it can use (no thrust in any stage).
 * → { stages: [{ F, ve, m0, dv }], total, lead(D), profile(D) } where lead(D) is how long before the node the burn
 * starts, and profile(D) the thrust programme for a burn of D m/s: [{ dur, acc(tau) }] (acceleration along the burn),
 * or null when the stages cannot give D.
 */
export function burnModel(vessel) {
  if (!vessel || typeof vessel.estimateDeltaV !== 'function') return null;
  vessel.estimateDeltaV();
  const stages = (vessel.stageInfo || []).filter(s => s.thrust > 0 && s.dv > 0 && s.ve > 0 && s.startMass > 0)
    .map(s => ({ F: s.thrust, ve: s.ve, m0: s.startMass, dv: s.dv }));
  if (!stages.length) return null;
  const total = stages.reduce((a, s) => a + s.dv, 0);
  const lead = D => { const h = stagedTime(stages, D / 2); return Number.isFinite(h) ? h : 0; };
  const profile = D => {
    if (!(D > EXEC_TOL)) return [];
    if (stagedTime(stages, D) === Infinity) return null;
    const segs = [];
    let left = D;
    for (const s of stages) {
      const mdot = s.F / s.ve;
      // left at mass m (this stage burning at full throttle): left - ve ln(m0 / m); the throttle comes down where that
      // equals 0.7 s of full thrust, F / m * 0.7. g(m) = (left - ve ln(m0/m)) - 0.7 F / m rises with m.
      const g = m => left - s.ve * Math.log(s.m0 / m) - EXEC_TAIL * s.F / m;
      const mEnd = s.m0 * Math.exp(-Math.min(left, s.dv) / s.ve);
      if (g(mEnd) < 0 || left <= s.dv) {
        let lo = mEnd, hi = s.m0, mt;
        if (g(hi) <= 0) mt = hi;
        else { for (let i = 0; i < 100 && hi - lo > 1e-9 * s.m0; i++) { const m = 0.5 * (lo + hi); if (g(m) > 0) hi = m; else lo = m; } mt = 0.5 * (lo + hi); }
        const dur = (s.m0 - mt) / mdot;
        if (dur > 0) segs.push({ dur, acc: tau => s.F / (s.m0 - mdot * tau) });
        const rem0 = left - s.ve * Math.log(s.m0 / mt);
        if (rem0 > EXEC_TOL) segs.push({ dur: EXEC_TAIL * Math.log(rem0 / EXEC_TOL), acc: tau => rem0 / EXEC_TAIL * Math.exp(-tau / EXEC_TAIL), tail: true });
        return segs;
      }
      segs.push({ dur: (s.m0 - mEnd) / mdot, acc: tau => s.F / (s.m0 - mdot * tau) });
      left -= s.dv;
    }
    return null;
  };
  return { stages, total, lead, profile };
}

/**
 * Integrate a state (pos, vel in `body`'s frame, at t) through segments [{ dur, acc(tau) }] with thrust along unit `u`
 * (acc 0 or no u: coast), by RK4, n[i] steps in segment i (filled in on first use from `step`, then kept).
 * Gravity: the system's gravity model. Returns { pos, vel, t } (new vectors).
 */
function integrate(body, pos, vel, t, segs, u, n, step = BURN_STEP) {
  const grav = gravityFor(body), gp = new Vector3();
  const accel = (p, tt, a, out) => {
    const R = p.length();
    out.copy(p).multiplyScalar(grav.centralFactor(body, R));
    if (grav.perturbs) out.add(grav.perturbation(body, p, tt, gp));
    if (a && u) out.addScaledVector(u, a);
    return out;
  };
  const P = pos.clone(), V = vel.clone();
  const p2 = new Vector3(), v2 = new Vector3(), k1v = new Vector3(), k2v = new Vector3(), k3v = new Vector3(), k4v = new Vector3();
  const k1p = new Vector3(), k2p = new Vector3(), k3p = new Vector3(), k4p = new Vector3();
  for (let i = 0; i < segs.length; i++) {
    const sg = segs[i];
    // the throttle-down decays with a 0.7 s time constant: a tenth of that per step there
    if (n[i] === undefined) n[i] = Math.max(2, Math.ceil(Math.abs(sg.dur) / (sg.tail ? Math.min(step, 0.1 * EXEC_TAIL) : step)));
    const N = n[i], h = sg.dur / N, A = sg.acc || (() => 0);
    for (let j = 0; j < N; j++) {
      const tau = j * h;
      k1p.copy(V); accel(P, t, A(tau), k1v);
      p2.copy(P).addScaledVector(k1p, h / 2); v2.copy(V).addScaledVector(k1v, h / 2);
      k2p.copy(v2); accel(p2, t + h / 2, A(tau + h / 2), k2v);
      p2.copy(P).addScaledVector(k2p, h / 2); v2.copy(V).addScaledVector(k2v, h / 2);
      k3p.copy(v2); accel(p2, t + h / 2, A(tau + h / 2), k3v);
      p2.copy(P).addScaledVector(k3p, h); v2.copy(V).addScaledVector(k3v, h);
      k4p.copy(v2); accel(p2, t + h, A(tau + h), k4v);
      P.addScaledVector(k1p, h / 6).addScaledVector(k2p, h / 3).addScaledVector(k3p, h / 3).addScaledVector(k4p, h / 6);
      V.addScaledVector(k1v, h / 6).addScaledVector(k2v, h / 3).addScaledVector(k3v, h / 3).addScaledVector(k4v, h / 6);
      t += h;
    }
  }
  return { pos: P, vel: V, t };
}

/** The periapsis altitude aimed at when none is given: see the header. */
export function defaultPeriapsis(target, conicPe = null) {
  const floor = Math.max(target.atmo ? target.atmo.height : 0, target.maxElevation || 0, (target.relief && target.relief[1]) || 0);
  if (Number.isFinite(conicPe) && conicPe > floor + 1000 && conicPe + target.radius < target.soi) return conicPe;
  return Math.max(100e3, target.atmo ? target.atmo.height + 20e3 : 0);
}

/** The periapsis altitude the node's conic plan gives at `target`, or null (no encounter in 3 patches). */
function conicPeriapsis(vessel, node, target, ut) {
  try {
    const o = vessel.getOrbit(ut);
    const o2 = applyManeuver(o, node.t, node.dv);
    const enc = predictPatches(o2, vessel.body, node.t, 3).find(p => p.body === target);
    return enc ? enc.orbit.periapsis - target.radius : null;
  } catch { return null; }
}

/** A vessel's state at time t (n-body): its rails path when it is on rails, else its current state propagated from ut;
 *  `nodes` (sorted, all before t) applied as impulses on the way. → { body, pos, vel } or { error }. */
function stateAt(world, vessel, ut, t, nodes = []) {
  let body = vessel.body, pos, vel, t0 = ut;
  const tr = world && world.trajectory;
  const legEnd = nodes.length ? nodes[0].t : t;
  if (vessel.onRails && tr && tr.kind === 'nbody' && typeof tr.path === 'function') {
    const pts = tr.path(vessel, ut, legEnd, 2);
    const last = pts[pts.length - 1];
    if (!last || Math.abs(last.t - legEnd) > 1e-6) return { error: 'vessel does not reach the node' };
    body = last.body; pos = last.pos.clone(); vel = last.vel.clone(); t0 = legEnd;
  } else {
    pos = new Vector3(vessel.pos.x, vessel.pos.y, vessel.pos.z); vel = new Vector3(vessel.vel.x, vessel.vel.y, vessel.vel.z);
  }
  for (let i = 0; ; i++) {
    const tEnd = i < nodes.length ? nodes[i].t : t;
    if (tEnd > t0) {
      const r = propagate(body, pos, vel, t0, tEnd);
      if (r.t < tEnd - 1e-6) return { error: 'vessel does not reach the node' };
      body = r.body; pos = r.pos; vel = r.vel; t0 = tEnd;
    }
    if (i >= nodes.length) break;
    const b = maneuverBasis(pos, vel), d = nodes[i].dv;
    vel = vel.clone().addScaledVector(b.prograde, d.prograde || 0).addScaledVector(b.normal, d.normal || 0).addScaledVector(b.radial, d.radial || 0);
  }
  return { body, pos, vel };
}

/**
 * How the burn of `node` is flown, from the state `pre` at node.t (earlier nodes `earlier` applied as impulses).
 * → { burn: 'finite' | 'impulse', note (why an impulse, or null), launch(dv: [prograde, normal, radial]) } or { error };
 * launch(dv) → { body, pos, vel, t, t0 }: the state where the coast starts (after cut-off) and the ignition time t0.
 */
function burnFlight(world, vessel, node, ut, pre, earlier, opts = {}) {
  const basis = maneuverBasis(pre.pos, pre.vel);
  const impulse = dv => ({ body: pre.body, pos: pre.pos, vel: pre.vel.clone().addScaledVector(basis.prograde, dv[0]).addScaledVector(basis.normal, dv[1]).addScaledVector(basis.radial, dv[2]), t: node.t, t0: node.t });
  const D0 = Math.hypot(...dvArr(dvOf(node.dv)));
  const bm = opts.burn === 'impulse' ? null : burnModel(vessel);
  let why = null, ref = null, tRef = null;
  if (opts.burn === 'impulse') why = 'asked for';
  else if (!bm) why = 'the vessel has no engine it can burn';
  else if (!(bm.total > D0)) why = `the stages hold ${Math.round(bm.total)} m/s, the node needs ${Math.round(D0)} m/s`;
  else {
    tRef = Math.max(ut, node.t - bm.lead(D0) - 30);
    if (earlier.some(n => n.t >= tRef)) why = 'another node lies within the burn';
    else {
      ref = stateAt(world, vessel, ut, tRef, earlier);
      if (ref.error) return { error: ref.error };
      if (ref.body !== pre.body) why = 'the burn would start in another sphere of influence';
    }
  }
  if (why) return { burn: 'impulse', note: why, launch: impulse };
  const nCoast = [], nBurn = [], gm = ref.body.gm, h = opts.burnStep > 0 ? opts.burnStep : BURN_STEP;
  const lag = opts.latency > 0 ? opts.latency : 0;
  const launch = dv => {
    const Dv = Math.hypot(dv[0], dv[1], dv[2]);
    const segs = bm.profile(Dv);
    if (!segs || !segs.length) return impulse(dv);
    const tS = Math.max(ut, node.t - bm.lead(Dv)) + lag;
    const s = integrate(ref.body, ref.pos, ref.vel, tRef, [{ dur: tS - tRef }], null, nCoast, h);
    // the direction Vessel.burnVector gives at ignition: the conic state at node.t from the state then
    let r = s.pos, v = s.vel;
    if (node.t > tS) { const k = Orbit.fromState(s.pos, s.vel, gm, tS).stateAt(node.t); r = k.r; v = k.v; }
    const b = maneuverBasis(r, v);
    const u = new Vector3().addScaledVector(b.prograde, dv[0]).addScaledVector(b.normal, dv[1]).addScaledVector(b.radial, dv[2]).normalize();
    const e = integrate(ref.body, s.pos, s.vel, tS, segs, u, nBurn, h);
    return { body: ref.body, pos: e.pos, vel: e.vel, t: e.t, t0: tS };
  };
  return { burn: 'finite', note: null, launch };
}

/**
 * The state after `node`'s burn as executeNode will fly it (or the impulse, when it cannot be flown): for the map's
 * node preview, so that it shows the path refineNode aims. opts: { world, ut, burn, burnStep }.
 * → { burn, note, body, pos, vel, t (cut-off), t0 (ignition) } or { error }.
 */
export function flownBurn(vessel, node, opts = {}) {
  const world = opts.world || null;
  const ut = Number.isFinite(opts.ut) ? opts.ut : (world && Number.isFinite(world.ut) ? world.ut : vessel._ut);
  if (!vessel || !node || !node.dv || !(node.t >= ut)) return { error: 'no node ahead' };
  const earlier = (vessel.nodes || []).filter(n => n !== node && n.t < node.t).sort((a, b) => a.t - b.t);
  const pre = stateAt(world, vessel, ut, node.t, earlier);
  if (pre.error) return { error: pre.error };
  const fl = burnFlight(world, vessel, node, ut, pre, earlier, opts);
  if (fl.error) return fl;
  return { burn: fl.burn, note: fl.note, ...fl.launch(dvArr(dvOf(node.dv))) };
}

/** Global states of sampled path S: [{ t, p, v }] (positions and velocities relative to the star). */
function globalSamples(S) {
  const gp = new Vector3(), gv = new Vector3();
  return S.map(x => ({ t: x.t, p: x.pos.clone().add(x.body.globalPosAt(x.t, gp)), v: x.vel.clone().add(x.body.globalVelAt(x.t, gv)) }));
}

/** Cubic Hermite state at time t on states G = [{ t, p, v }] (sorted by t) → { p, v } into outP / outV, or null. */
function hermiteAt(G, t, outP, outV) {
  const n = G.length;
  if (!n || t < G[0].t || t > G[n - 1].t) return null;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (G[m].t <= t) lo = m; else hi = m; }
  const a = G[lo], b = G[hi], h = b.t - a.t;
  if (!(h > 0)) { outP.copy(a.p); if (outV) outV.copy(a.v); return outP; }
  const s = (t - a.t) / h, s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  outP.set(0, 0, 0).addScaledVector(a.p, h00).addScaledVector(a.v, h10 * h).addScaledVector(b.p, h01).addScaledVector(b.v, h11 * h);
  if (outV) {
    const d00 = (6 * s2 - 6 * s) / h, d10 = 3 * s2 - 4 * s + 1, d01 = (-6 * s2 + 6 * s) / h, d11 = 3 * s2 - 2 * s;
    outV.set(0, 0, 0).addScaledVector(a.v, d10).addScaledVector(b.v, d11).addScaledVector(a.p, d00).addScaledVector(b.p, d01);
  }
  return outP;
}

/**
 * Closest approach of sampled path S to a target whose global state is other(t, outP, outV): the path is taken
 * relative to the target at each sample (crossings of spheres of influence then need no care) and interpolated by
 * cubic Hermite between samples, so a sphere of influence crossed in one or two steps is still searched through.
 * → { t, rel (relative position), vrel, d } or null.
 */
function closest(S, other) {
  if (!S.length) return null;
  const G = globalSamples(S), op = new Vector3(), ov = new Vector3();
  const R = [];
  for (const g of G) {
    if (!other(g.t, op, ov) || !Number.isFinite(op.x)) continue;
    R.push({ t: g.t, p: g.p.clone().sub(op), v: g.v.clone().sub(ov) });
  }
  if (!R.length) return null;
  const p = new Vector3();
  const dist = t => (hermiteAt(R, t, p) ? p.length() : Infinity);
  let bi = 0, bd = Infinity;
  for (let i = 0; i < R.length; i++) { const d = R[i].p.length(); if (d < bd) { bd = d; bi = i; } }
  // golden-section search over the steps on either side of the closest sample
  let a = R[Math.max(0, bi - 1)].t, b = R[Math.min(R.length - 1, bi + 1)].t;
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a), d = a + g * (b - a), fc = dist(c), fd = dist(d);
  for (let k = 0; k < 80 && b - a > 1e-3; k++) {
    if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = dist(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = dist(d); }
  }
  let t = (a + b) / 2;
  if (bd < dist(t)) t = R[bi].t;
  const vrel = new Vector3();
  hermiteAt(R, t, p, vrel);
  return { t, rel: p.clone(), vrel, d: p.length() };
}

/** Solve the 3x3 system A x = y (rows of A). Returns null when singular. */
function solve3(A, y) {
  const [a, b, c] = A;
  const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  if (!Number.isFinite(det) || Math.abs(det) < 1e-30) return null;
  const col = (i, v) => A.map((r, k) => r.map((x, j) => (j === i ? v[k] : x)));
  const d3 = M => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
  return [d3(col(0, y)) / det, d3(col(1, y)) / det, d3(col(2, y)) / det];
}

/**
 * Refine `node` (one of vessel.nodes) so that the numeric path meets `target`. See the header for the contract.
 * Synchronous; the map awaits it all the same.
 */
export function refineNode(vessel, node, target, opts = {}) {
  const t00 = now();
  const { world = null, maxIter = DEFAULT_MAX_ITER, tol = DEFAULT_TOL } = opts;
  const ut = Number.isFinite(opts.ut) ? opts.ut : (world && Number.isFinite(world.ut) ? world.ut : vessel._ut);
  let evaluations = 0;
  const base = { converged: false, iterations: 0, miss: NaN, reason: null, achieved: null, wanted: null, dv: node && node.dv ? dvOf(node.dv) : null };
  const done = r => Object.assign(base, r, { evaluations, ms: Math.round((now() - t00) * 10) / 10 });
  const fail = (reason, extra = {}) => done({ reason, ...extra });

  if (!vessel || !node || !node.dv) return fail('no node');
  if (!isBody(target) && !isVessel(target)) return fail('no target');
  if (target === vessel) return fail('the vessel cannot target itself');
  if (gravityMode(vessel.body.system) !== 'nbody') return fail('n-body gravity is off');
  if (!Number.isFinite(ut)) return fail('no time given');
  if (!(node.t >= ut)) return fail('node is in the past');
  if (node.rem) return fail('node burn already started');

  const body = isBody(target);
  // the goal: what the caller asks for, else the goal an earlier refine of this node stored on it (same target), else
  // the default. Stored on the node when it converges, so a second press aims at the same thing.
  const kind = body ? 'body' : 'vessel';
  const kept = node.goal && node.goal.kind === kind && node.goal.target === target.id ? node.goal : null;
  let wantedAlt = null, D;
  if (body) {
    if (Number.isFinite(opts.periapsis)) { wantedAlt = opts.periapsis; base.goal = 'asked'; }
    else if (kept && Number.isFinite(kept.periapsis)) { wantedAlt = kept.periapsis; base.goal = 'kept'; }
    else { wantedAlt = defaultPeriapsis(target, conicPeriapsis(vessel, node, target, ut)); base.goal = 'default'; }
    D = target.radius + wantedAlt;
    base.wanted = { periapsis: wantedAlt };
  } else {
    if (Number.isFinite(opts.distance)) { D = Math.max(0, opts.distance); base.goal = 'asked'; }
    else if (Number.isFinite(opts.periapsis)) { D = Math.max(0, opts.periapsis); base.goal = 'asked'; }
    else if (kept && Number.isFinite(kept.distance)) { D = kept.distance; base.goal = 'kept'; }
    else { D = 0; base.goal = 'default'; }
    base.wanted = { distance: D };
  }

  // the state at the node, before its burn (earlier nodes applied)
  const earlier = (vessel.nodes || []).filter(n => n !== node && n.t < node.t).sort((a, b) => a.t - b.t);
  const pre = stateAt(world, vessel, ut, node.t, earlier);
  if (pre.error) return fail(pre.error);
  const basis = maneuverBasis(pre.pos, pre.vel);
  const velAfter = dv => pre.vel.clone().addScaledVector(basis.prograde, dv[0]).addScaledVector(basis.normal, dv[1]).addScaledVector(basis.radial, dv[2]);

  // ---- the burn: finite, as executeNode will fly it (see burnModel), or an impulse at node.t
  const fl = burnFlight(world, vessel, node, ut, pre, earlier, opts);
  if (fl.error) return fail(fl.error);
  const launch = fl.launch;
  base.burn = fl.burn; base.burnNote = fl.note;

  // propagation horizon after the burn
  let horizon = opts.horizon;
  if (!Number.isFinite(horizon)) {
    if (body) horizon = Math.min(60 * DAY, Math.max(2 * DAY, target.orbit && Number.isFinite(target.orbit.period) ? target.orbit.period : 30 * DAY));
    else {
      let P = Infinity; try { P = Orbit.fromState(pre.pos, velAfter(dvArr(dvOf(node.dv))), pre.body.gm, node.t).period; } catch { /* open */ }
      horizon = Math.min(30 * DAY, Math.max(DAY, Number.isFinite(P) ? 2 * P : 10 * DAY));
    }
  }
  const t1 = node.t + horizon;

  // where the target is: a function (t, out) -> global position
  let otherAt;                     // (t, outP, outV) -> outP: the target's global state, or null outside its known span
  if (body) otherAt = (t, outP, outV) => { target.globalVelAt(t, outV); return target.globalPosAt(t, outP); };
  else {
    const ts = stateAt(world, target, ut, ut);
    if (ts.error) return fail('target vessel has no path');
    evaluations++;
    const r = propagate(ts.body, ts.pos, ts.vel, ut, t1, { samples: 1e6 });
    const TG = globalSamples(r.samples);
    otherAt = (t, outP, outV) => hermiteAt(TG, t, outP, outV);
  }

  // ---- evaluations
  /** Body target: periapsis in the target's SOI → { enc: true, rp, t } or null (no encounter). */
  const periapsisOf = dv => {
    evaluations++;
    let prev = null;
    const L = launch(dv);
    const r = propagate(L.body, L.pos, L.vel, L.t, t1, {
      stopAt: s => { if (s.body !== target) return false; if (s.pos.dot(s.vel) >= 0) return true; prev = s; return false; },
    });
    if (r.body !== target) return null;
    if (r.endType !== 'stop') {
      // impact or air before periapsis: the osculating periapsis of the last state (below the surface or the air), so
      // the miss stays a smooth function of the burn
      return { enc: true, rp: Orbit.fromState(r.pos, r.vel, target.gm, r.t).periapsis, t: r.t, end: r.endType };
    }
    if (!prev) return { enc: true, rp: r.pos.length(), t: r.t, end: 'grazing' };   // already outbound on entry
    // periapsis lies between node `prev` and the stop node. The path between nodes is a partial step from the node
    // before (flight.js), and a path started from `prev` makes the same steps, so propagating from `prev` gives the
    // path's own state at any t in there. Newton on the time: osculating time to periapsis from the state at tp.
    let tp = prev.t + Orbit.fromState(prev.pos, prev.vel, target.gm, prev.t).timeToPeriapsis(prev.t), st = null;
    for (let j = 0; j < 4; j++) {
      tp = Math.min(Math.max(tp, prev.t), r.t);
      evaluations++;
      st = propagate(target, prev.pos, prev.vel, prev.t, tp);
      if (st.endType || st.body !== target) break;
      const dt = Orbit.fromState(st.pos, st.vel, target.gm, tp).timeToPeriapsis(tp);
      if (!Number.isFinite(dt) || Math.abs(dt) < 1e-3) break;
      tp += dt;
    }
    if (st.endType) return { enc: true, rp: Orbit.fromState(st.pos, st.vel, target.gm, st.t).periapsis, t: st.t, end: st.endType };
    return { enc: true, rp: st.pos.length(), t: st.t, end: 'periapsis' };
  };
  /** Closest approach on the sampled path → { t, rel, d } or null. */
  const approachOf = dv => {
    evaluations++;
    const L = launch(dv);
    const r = propagate(L.body, L.pos, L.vel, L.t, t1, { samples: 1e6 });
    return closest(r.samples, otherAt);
  };
  /** Full evaluation → { merit, phase, ...achieved }. merit is the miss for the report (body w/o encounter: 1e12+). */
  const evaluate = dv => {
    let p = null;
    if (body) {
      p = periapsisOf(dv);
      if (p && p.rp < deep) return { phase: 'B', merit: Math.abs(p.rp - D), miss: Math.abs(p.rp - D), achieved: { encounter: true, periapsis: p.rp - target.radius, radius: p.rp, t: p.t }, p };
    }
    const c = approachOf(dv);
    if (!c || !Number.isFinite(c.d)) return null;
    const miss = Math.abs(c.d - D);
    return { phase: 'A', merit: (body ? 1e12 : 0) + miss, miss, achieved: body ? { encounter: !!p, distance: c.d, t: c.t } : { distance: c.d, t: c.t }, c };
  };

  // the periapsis is only aimed at directly once the path passes well inside the sphere of influence: near its edge
  // the periapsis jumps as the path grazes in and out, and closest-approach aiming does better there
  const deep = body ? Math.min(target.soi, Math.max(0.6 * target.soi, (D + target.soi) / 2)) : 0;
  let x = dvArr(dvOf(node.dv));
  const x0 = x.slice();
  let cur = evaluate(x);
  const report = (e, xx) => {
    const L = base.burn === 'finite' ? launch(xx) : null;
    return { ...(e ? { miss: e.miss, achieved: e.achieved } : {}), dv: arrDv(xx), dvChange: Math.hypot(xx[0] - x0[0], xx[1] - x0[1], xx[2] - x0[2]),
      burnStart: L ? L.t0 : node.t, burnEnd: L ? L.t : node.t };
  };
  // a periapsis the target's sphere of influence cannot hold, or one below its surface, cannot be met (C2: say so)
  if (body && D >= target.soi) {
    return fail(`target unreachable: a periapsis of ${km(wantedAlt)} km lies beyond ${target.name}'s sphere of influence (${km(target.soi - target.radius)} km altitude)`, report(cur, x));
  }
  if (body && wantedAlt < 0) return fail(`target unreachable: a periapsis of ${km(wantedAlt)} km is below ${target.name}'s surface`, report(cur, x));
  if (!cur) return fail(body ? `no encounter with ${target.name}: the path never comes near it` : 'no closest approach found', report(null, x));


  let k = 0;
  for (; k < maxIter && (cur.miss > tol || (body && cur.phase !== 'B')); k++) {
    // Newton direction
    let step = null;
    if (cur.phase === 'B') {
      const f = cur.p.rp - D, g = [0, 0, 0];
      let ok = true;
      for (let i = 0; i < 3; i++) {
        const xi = x.slice(); xi[i] += FD_STEP;
        const pi = periapsisOf(xi);
        if (!pi) { ok = false; break; }
        g[i] = (pi.rp - cur.p.rp) / FD_STEP;
      }
      const g2 = g[0] * g[0] + g[1] * g[1] + g[2] * g[2];
      if (ok && g2 > 0) step = g.map(gi => -f * gi / g2);
      else if (!cur.c) cur.c = approachOf(x);       // a difference left the SOI: aim by closest approach this once
    }
    if (!step && cur.c) {
      // a vessel, or a body not met yet: the relative position at closest approach (time left free), aimed at D along
      // its present direction. Only its part across the relative velocity counts (B-plane style): J projected there has rank 2, so the step is
      // the minimum-norm (Levenberg-Marquardt) solution.
      const r0 = cur.c.rel, len = r0.length();
      const wv = cur.c.vrel && cur.c.vrel.lengthSq() > 0 ? cur.c.vrel.clone().normalize() : null;
      const proj = u => (wv ? u.clone().addScaledVector(wv, -u.dot(wv)) : u.clone());
      const y = proj(r0.clone().sub(len > 0 ? r0.clone().multiplyScalar(D / len) : new Vector3()));
      const cols = [];
      let ok = true;
      for (let i = 0; i < 3; i++) {
        const xi = x.slice(); xi[i] += FD_STEP_A;
        const ci = approachOf(xi);
        if (!ci || !Number.isFinite(ci.d)) { ok = false; break; }
        cols.push(proj(ci.rel.clone().sub(r0)).divideScalar(FD_STEP_A));
      }
      if (ok) {
        const J = [0, 1, 2].map(r => cols.map(c => (r === 0 ? c.x : r === 1 ? c.y : c.z)));
        const JJ = [0, 1, 2].map(a => [0, 1, 2].map(b => J[a][0] * J[b][0] + J[a][1] * J[b][1] + J[a][2] * J[b][2]));
        const mu = 1e-9 * (JJ[0][0] + JJ[1][1] + JJ[2][2]);
        for (let i = 0; i < 3; i++) JJ[i][i] += mu;
        const z = solve3(JJ, [-y.x, -y.y, -y.z]);
        if (z) step = [0, 1, 2].map(i => J[0][i] * z[0] + J[1][i] * z[1] + J[2][i] * z[2]);
        if (step && !step.every(Number.isFinite)) step = null;
      }
    }
    if (!step) return fail(`diverged: no usable derivative at iteration ${k + 1}`, { iterations: k, ...report(cur, x) });
    // damping: cap the size, then halve until the miss shrinks
    const n = Math.hypot(...step), cap = Math.max(25, 0.3 * Math.hypot(...x));
    let lam = n > cap ? cap / n : 1, next = null, xn = null;
    for (let h = 0; h <= MAX_HALVINGS; h++, lam *= 0.5) {
      const xt = x.map((xi, i) => xi + lam * step[i]);
      const e = evaluate(xt);
      if (e && e.merit < cur.merit) { next = e; xn = xt; break; }
    }
    if (!next) return fail(`diverged: no damped step reduced the miss (${km(cur.miss)} km) at iteration ${k + 1}`, { iterations: k + 1, ...report(cur, x) });
    x = xn; cur = next;
    if (opts.log) opts.log({ iteration: k + 1, phase: cur.phase, miss: cur.miss, lam, step, dv: arrDv(x), achieved: cur.achieved });
  }

  if (cur.miss <= tol && !(body && cur.phase !== 'B')) {
    const d = arrDv(x);
    node.dv.prograde = d.prograde; node.dv.normal = d.normal; node.dv.radial = d.radial;
    node.goal = body ? { kind, target: target.id, periapsis: wantedAlt } : { kind, target: target.id, distance: D };
    return done({ converged: true, iterations: k, reason: null, ...report(cur, x) });
  }
  if (body && cur.phase !== 'B') {
    const where = cur.achieved.encounter ? 'too near the edge of its sphere of influence to aim the periapsis' : 'outside its sphere of influence';
    return fail(`no encounter with ${target.name} after ${k} iterations: closest approach ${km(cur.achieved.distance - target.radius)} km above its surface, ${where}`, { iterations: k, ...report(cur, x) });
  }
  return fail(`max iterations (${maxIter}) reached`, { iterations: k, ...report(cur, x) });
}
