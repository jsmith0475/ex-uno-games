// Group 16: flying in n-body gravity (phase E3, docs/NBODY_FLIGHT.md requirement E1).
//
// The game is driven ONLY through its public surface: the core contract of docs/NBODY_FLIGHT.md (setGravityMode,
// gravityMode, NBodyTrajectory.path, propagate) and the existing World / vessel API (spawn, setWarp, step, warpTo,
// stage, ctrl). The internals of js/core/nbody/flight.js were not read when this file was written. The judge is
// tests/verify/ref_nbody.mjs: a vessel there is a massless test particle carried through the whole self-consistent
// system (convention C1 from t = 0) by the adaptive 15th-order Gauss-Radau integrator (IAS15 form), barycentric,
// with no sphere of influence, no frame change and no fixed step: the opposite kind of method from the game's rails
// (a fixed-step Wisdom-Holman split in the frame of the current body).
//
// How tolerances are set (before any check first ran; see docs/PHYSICS_VERIFICATION.md, the group 16 section):
//
//   THE 1 % RULE. Where the game and the reference integrate the same n-body motion, the game must reproduce the part
//   of the motion that is NOT the conic to 1 %: |game - ref| <= 0.01 * |ref - conic| + FLOOR. `conic` is the closed
//   form Kepler orbit (ref.mjs keplerUV) of the same start state about the starting body. Reasons: (1) in a Wisdom-
//   Holman split the Kepler drift is exact, so the method's error is a fraction of the perturbation, not of the orbit;
//   a second-order split at 30 steps per orbit already makes that fraction about 1e-3, and the spec asks for a
//   higher-order composition (A3); (2) for a player, the n-body path on the map is drawn beside the conic one (B4),
//   and 1 % of the gap between them is below what the map can show at the scale where the gap is visible.
//   FLOOR = 0.5 m: the stated read-back accuracy of the game's body table for moons (group 6f tolerance). The vessel's
//   global position includes its body's position, and the bodies are not this phase's code.
//
//   THE REFERENCE MUST BE 10x BETTER than what it judges: every reference run used for a 1 % check is repeated at a
//   looser IAS15 setting (rtol 1e-10 against 1e-12) and the two must agree to a tenth of that check's tolerance.
//
//   ROUND-OFF CHECKS. The spec makes some things exact by construction: the rails path does not depend on the warp
//   rate (A3), the map path and the flown path come from one integration (B1), and with no other body the rails are
//   the conic (A3). Those checks get round-off tolerances, derived where each is made.
import { World, SYSTEM, A, V as arrV, simpleShip, capsule, spawn } from './harness.mjs';
import { WARP_RATES, PHYSICS_WARP_MAX } from '../../js/core/world.js';
import { buildSystem } from '../../js/core/bodies.js';
import * as AP from '../../js/core/autopilot.js';
import * as R from './ref.mjs';
import * as N from './ref_nbody.mjs';

const sys = R.readSystem();
const DAY = 86400, km = 1000;
const verda = sys.byId.verda, pell = sys.byId.pell;
const FLOOR = 0.5;                       // m, see the header
const RAILS = WARP_RATES.map((r, i) => i).filter(i => i > PHYSICS_WARP_MAX);
const T0 = 5000;                         // s: start time of the flights (not 0, so the ephemeris is not at its seed)

// ------------------------------------------------------------------------------------------ the game side
let F = null, Ferr = null;
async function core() {
  if (!F && !Ferr) { try { F = await import('../../js/core/nbody/flight.js'); } catch (e) { Ferr = e; } }
  return F;
}
async function need(S) {
  const f = await core();
  if (!f) S.ok('js/core/nbody/flight.js loads (the phase E3 core module)', false, String((Ferr && Ferr.message) || Ferr).split('\n')[0].slice(0, 160));
  return f;
}
const arr3 = x => (Array.isArray(x) ? x : x instanceof Float64Array ? Array.from(x) : [x.x, x.y, x.z]);
const idOf = b => (typeof b === 'string' ? b : b && b.id);
const sub = R.sub, add = R.add, dist = R.dist, norm = R.norm;

const usedWorlds = [];
/** A World in n-body mode at ut = t0 (stock system unless given). Every world made here is put back to conic at the end. */
function nbodyWorld(t0, system = SYSTEM) {
  const w = new World({ ut: t0 });
  F.setGravityMode(system, 'nbody', { world: w });
  usedWorlds.push({ w, system });
  return w;
}
/** Put every system touched back to conic mode (other groups share the stock SYSTEM in this process). */
function restoreConic() {
  for (const { w, system } of usedWorlds.splice(0)) { try { F.setGravityMode(system, 'conic', { world: w }); } catch (e) { /* reported by the caller */ } }
}
/** A World on the stock system in conic mode (puts the stock system back to conic first). */
function conicWorld(t0) {
  restoreConic();
  const w = new World({ ut: t0 });
  F.setGravityMode(SYSTEM, 'conic', { world: w });
  return w;
}
async function guarded(S, fn) {
  const f = await need(S); if (!f) return;
  try { await fn(); } finally { restoreConic(); }
}

/** n-body world with a capsule landed on the pad as the active vessel; the test vessel coasts on rails in the
 *  background, so every rails rate is allowed at any altitude and the test vessel is never put under physics. */
function background(t0, bodyId, r, v) {
  const w = nbodyWorld(t0);
  const anchor = w.launch(capsule(), { crew: ['Bo'] });
  const ves = spawn(w, capsule(), bodyId, r, v, { makeActive: false });
  w.switchTo(anchor);
  return { w, ves };
}

/**
 * Advance the world to tEnd at the rails rate index `idx` and no other. Wall-clock slices are 1/60 s (a frame) when that
 * keeps the number of World.step calls under `cap`; otherwise the span is cut into about `cap` slices whose length is
 * scaled by a factor that differs from rate to rate, so no two rates are asked for states at the same times. The last
 * slice is cut to land on tEnd; the end time can miss it by an ulp of ut, which states() corrects to first order.
 * Returns { calls, off: calls not made at rate idx }.
 */
function flyAtRate(w, idx, tEnd, cap = 3000) {
  const rate = WARP_RATES[idx];
  let sim = rate / 60;
  if ((tEnd - w.ut) / sim > cap) sim = (tEnd - w.ut) / cap * (1 + 0.1 * ((idx * 0.6180339887) % 1));
  let calls = 0, off = 0;
  w.setWarp(idx);
  while (tEnd - w.ut > 1e-9 && calls < 4 * cap + 1000) {
    if (w.warpIndex !== idx) { w.setWarp(idx); if (w.warpIndex !== idx) off++; }
    w.step(Math.min(sim, tEnd - w.ut) / WARP_RATES[w.warpIndex]);
    calls++;
  }
  return { calls, off };
}
/** The game vessel's state at time t (first-order correction for an end time that missed t by rounding):
 *  { body: id, rel: { r, v } in its body's frame, global: [3] (body's global position from the GAME ephemeris + rel) }. */
function gameState(w, ves, t = w.ut) {
  const dt = t - w.ut;
  const r = add(A(ves.pos), R.scale(A(ves.vel), dt)), v = A(ves.vel);
  const bg = add(A(ves.body.globalPosAt(w.ut)), R.scale(A(ves.body.globalVelAt(w.ut)), dt));
  return { body: ves.body.id, rel: { r, v }, global: add(bg, r) };
}
/** Global position of a game body at t, as an array. */
const gameBodyPos = (id, t) => A(SYSTEM.byId[id].globalPosAt(t));

// ------------------------------------------------------------------------------------------ the reference side
/** Reference run of one particle from `start` ({ body, r, v } at t0) to t1, at rtol 1e-12 and 1e-10.
 *  Returns { end: global state [6], rel(bodyId) -> {r, v} at t1, loose: global position at rtol 1e-10, run }. */
function refRun(start, t0, t1, { sampleTimes = [], loose = true } = {}) {
  const run = N.refParticles(sys, t0, [start], t1, { sampleTimes });
  const end = N.refGlobal(run.end, run.nb);
  const out = { run, end, rel: id => N.refRel(run.end, run.nb, run.byId[id]), bodyAt: (id) => N.refGlobal(run.end, run.byId[id]) };
  if (loose) { const l = N.refParticles(sys, t0, [start], t1, { rtol: 1e-10 }); out.loose = N.refGlobal(l.end, l.nb); }
  return out;
}
/** |ref - conic| at t1 relative to the starting body: the size of the n-body part of the motion. */
function effectSize(start, t0, t1, ref) {
  const kep = R.keplerUV(start.r, start.v, sys.byId[start.body].gm, t1 - t0);
  return dist(ref.rel(start.body).r, kep.r);
}
const tol1 = effect => 0.01 * effect + FLOOR;

// ------------------------------------------------------------------------------------------ cases
function lowOrbit() {
  const r0 = verda.radius + 120e3, vc = R.circularSpeed(verda.gm, r0), inc = 30 * Math.PI / 180;
  return { name: 'low Verda orbit (120 km, 30 deg)', body: 'verda', r: [r0, 0, 0], v: [0, vc * Math.sin(inc), -vc * Math.cos(inc)] };
}
function highOrbit() {
  // inside Pell's orbit (12,500 km), e = 0.1, 10 deg: Pell's tide is about 1e-2 of Verda's pull at apoapsis
  const a = 7.0e6, e = 0.1, rp = a * (1 - e), vp = Math.sqrt(verda.gm * (1 + e) / rp), inc = 10 * Math.PI / 180;
  return { name: 'high Verda orbit (a 7,000 km, e 0.1, 10 deg) perturbed by Pell', body: 'verda', r: [rp, 0, 0], v: [0, vp * Math.sin(inc), -vp * Math.cos(inc)] };
}
/** e = 0.9 from a 120 km periapsis: the first hours of every transfer burned from low orbit (apoapsis 13,100 km). */
function eccentric() {
  const rp = verda.radius + 120e3, e = 0.9, vp = Math.sqrt(verda.gm * (1 + e) / rp);
  return { name: 'eccentric Verda orbit (periapsis 120 km, e 0.9)', body: 'verda', r: [rp, 0, 0], v: [0, 0, -vp] };
}
/** Closest approach of the reference particle to body `id` between t0 and t1, sampled every dt and refined by a
 *  parabola through the three samples around the minimum. Returns { d, t } (or d = Infinity). */
function refClosest(start, t0, t1, id, dt = 20) {
  const ts = []; for (let t = t0 + dt; t < t1; t += dt) ts.push(t);
  const run = N.refParticles(sys, t0, [start], t1, { sampleTimes: ts });
  const j = run.byId[id];
  const ds = run.samples.map(s => ({ t: s.t, d: dist(N.refGlobal(s.state, run.nb).slice(0, 3), N.refGlobal(s.state, j).slice(0, 3)) }));
  let best = { d: Infinity, t: NaN };
  for (let i = 1; i + 1 < ds.length; i++) {
    const [a, b, c] = [ds[i - 1], ds[i], ds[i + 1]];
    if (b.d <= a.d && b.d <= c.d && b.d < best.d) {
      const den = a.d - 2 * b.d + c.d, x = den > 0 ? 0.5 * (a.d - c.d) / den : 0;
      best = { d: b.d - 0.25 * (a.d - c.d) * x, t: b.t + x * dt };
    }
  }
  return best;
}
/** Verda to Pell transfer. The burn comes from the game's conic planner (a fresh conic World); the reference then
 *  adjusts the burn by a few m/s (secant on the prograde delta-v) so that, in n-body gravity with the C1 Pell, the
 *  closest approach is about 300 km above Pell: a case that crosses the sphere of influence and does not hit. */
let _transfer = null;
function transfer() {
  if (_transfer) return _transfer;
  const r1 = verda.radius + 120e3, vc = R.circularSpeed(verda.gm, r1);
  const w0 = new World({ ut: T0 });
  const v0 = spawn(w0, simpleShip(), 'verda', [r1, 0, 0], [0, 0, -vc]);
  const plan = AP.planHohmannToMoon(w0, v0, SYSTEM.byId.pell);
  if (!plan) return (_transfer = null);
  const tb = plan.node.t, at = R.keplerUV([r1, 0, 0], [0, 0, -vc], verda.gm, tb - T0);
  const mk = dv => ({ name: 'Verda to Pell transfer', body: 'verda', r: at.r, v: add(at.v, R.scale(R.unit(at.v), dv)) });
  const horizon = tb + 2 * DAY;
  const alt = dv => { const c = refClosest(mk(dv), tb, horizon, 'pell', 60); return { alt: c.d - pell.radius, t: c.t }; };
  let d0 = plan.dv, a0 = alt(d0), d1 = d0 + 0.5, a1 = alt(d1);
  for (let k = 0; k < 8 && Math.abs(a1.alt - 300e3) > 30e3; k++) {
    let dn = d1 + (300e3 - a1.alt) * (d1 - d0) / (a1.alt - a0.alt);
    if (!Number.isFinite(dn) || Math.abs(dn - d1) > 5) dn = d1 + Math.sign(300e3 - a1.alt) * Math.sign((a1.alt - a0.alt) / (d1 - d0) || 1) * 1;
    d0 = d1; a0 = a1; d1 = dn; a1 = alt(d1);
  }
  const fine = refClosest(mk(d1), tb, horizon, 'pell', 20);
  // end 1 hour after the closest approach: the path enters Pell's sphere of influence, swings by, and is on its way out
  return (_transfer = { start: mk(d1), t0: tb, t1: fine.t + 3600, plannedDv: plan.dv, dv: d1, peAlt: fine.d - pell.radius, tPe: fine.t });
}

// ------------------------------------------------------------------------------------------ 16a rails vs the reference
async function railsVsReference(S, long) {
  await guarded(S, async () => {
    const two = [RAILS[0], RAILS[RAILS.length - 1]];
    const list = [{ c: lowOrbit(), span: long ? DAY : 3 * 3600, rates: long ? RAILS : two }];
    if (long) list.push({ c: highOrbit(), span: 3 * DAY, rates: RAILS });
    list.push({ c: eccentric(), span: 2 * 3600, rates: long ? RAILS : two });
    if (long) {
      const tr = transfer();
      if (!S.ok('transfer case set up (conic planner, then the reference aims it 300 km above Pell)', !!tr)) return;
      S.info('transfer: planner burn / burn used / reference closest approach above Pell', `${tr.plannedDv.toFixed(2)} m/s / ${tr.dv.toFixed(2)} m/s / ${(tr.peAlt / km).toFixed(1)} km`);
      list.push({ c: tr.start, span: tr.t1 - tr.t0, t0: tr.t0, rates: RAILS });
    }
    for (const { c, span, rates, t0 = T0 } of list) {
      const t1 = t0 + span;
      const ref = refRun(c, t0, t1);
      const effect = effectSize(c, t0, t1, ref), tol = tol1(effect);
      const hrs = (span / 3600).toFixed(1);
      S.info(`${c.name}, ${hrs} h: reference n-body minus the conic about ${c.body} (the n-body part of the motion)`, effect, 'm');
      S.check(`  reference soundness: IAS15 rtol 1e-12 vs 1e-10, end position (must be < 1/10 of the check tolerance)`, 0, dist(ref.end, ref.loose), 0.1 * tol, { unit: 'm' });
      const ends = [];
      for (const idx of rates) {
        const { w, ves } = background(t0, c.body, c.r, c.v);
        const fl = flyAtRate(w, idx, t1);
        const g = gameState(w, ves, t1);
        ends.push({ idx, g, fl, dead: ves.dead });
        if (ves.dead) { S.ok(`  ${WARP_RATES[idx]}x: vessel survives the coast`, false, 'destroyed'); continue; }
        S.check(`  rails at ${WARP_RATES[idx]}x (${fl.calls} steps): final global position vs reference (1 % rule, effect ${(effect / km).toFixed(2)} km)`, 0, dist(g.global, ref.end), tol, { unit: 'm', note: `ends in ${g.body}; relative to ${c.body} ${dist(sub(g.global, gameBodyPos(c.body, t1)), ref.rel(c.body).r).toFixed(3)} m` });
        if (fl.off) S.ok(`  ${WARP_RATES[idx]}x held for the whole coast`, false, `${fl.off} steps at another rate`);
      }
      // the same path at every rate (A3). The end state is a partial step from the grid node before t1, so it is one
      // deterministic function of the start; the only allowed difference is the end-time correction in gameState
      // (one ulp of ut, ~1e-11 s at these times, times the speed: < 1e-7 m). Tolerance: 1 micrometre.
      const live = ends.filter(e => !e.dead);
      if (live.length > 1) {
        let worst = 0, pair = '';
        for (const e of live) { const d = dist(e.g.global, live[0].g.global); if (d > worst) { worst = d; pair = `${WARP_RATES[e.idx]}x vs ${WARP_RATES[live[0].idx]}x`; } }
        const same = live.filter(e => e.g.body === live[0].g.body).length === live.length;
        S.ok(`  ${c.name}: ends in the same body at every rate`, same, live.map(e => e.g.body).join(' '));
        S.check(`  ${c.name}: same path at every rails rate (${live.map(e => WARP_RATES[e.idx]).join(', ')}x): worst end difference (${pair || '-'})`, 0, worst, 1e-6, { unit: 'm' });
      }
    }
  });
}

// ------------------------------------------------------------------------------------------ 16b map path vs flown path
async function mapPath(S, long) {
  await guarded(S, async () => {
    const list = long ? [{ c: highOrbit(), span: 3 * DAY }] : [{ c: lowOrbit(), span: 2 * 3600 }];
    if (long) { const tr = transfer(); if (tr) list.push({ c: tr.start, t0: tr.t0, span: tr.t1 - tr.t0 }); }
    for (const { c, span, t0 = T0 } of list) {
      const t1 = t0 + span;
      const { w, ves } = background(t0, c.body, c.r, c.v);
      w.setWarp(RAILS[RAILS.length - 1]);
      w.step(1e-6);                                 // goes onto rails at t0 (World._enterRails), 0.1 s of flight
      if (!S.ok(`${c.name}: the vessel is on rails`, ves.onRails)) continue;
      if (!S.ok('world.trajectory has path() (core contract)', typeof w.trajectory.path === 'function', w.trajectory && w.trajectory.kind)) continue;
      const path = w.trajectory.path(ves, w.ut, t1, 400);
      if (!S.ok(`  path() returns points (asked for at most 400)`, Array.isArray(path) && path.length > 1 && path.length <= 400, `${path && path.length} points`)) continue;
      S.ok('  path() ends no later than asked', path[path.length - 1].t <= t1 + 1e-6 && path[0].t >= w.ut - 1e-6, `${path[0].t.toFixed(1)} .. ${path[path.length - 1].t.toFixed(1)} s`);
      // fly to every k-th path point and compare where the vessel IS with where the map said it would be. B1: one
      // source of truth, so the two are the same arithmetic: tolerance 1 micrometre (as for the warp-rate check).
      const pick = path.filter((p, i) => i % Math.max(1, Math.floor(path.length / 40)) === 0 || i === path.length - 1 || path.some(q => q !== p && q.t === p.t)).filter(p => p.t > w.ut + 1e-3);
      let worstAt = '';
      let worst = 0, worstT = NaN, bodyMiss = 0, worstRef = 0, worstRatio = 0, worstB = 0, nB = 0, soiMiss = 0;
      const sampleTimes = pick.map(p => p.t).filter(t => t < t1);
      const ref = N.refParticles(sys, t0, [c], t1, { sampleTimes });
      const refAt = new Map(ref.samples.map(s => [s.t, s.state])); refAt.set(t1, ref.end);
      for (const p of pick) {
        flyAtRate(w, RAILS[RAILS.length - 1], p.t, 50);
        const g = gameState(w, ves, p.t);
        if (g.body !== idOf(p.body)) {
          // A sphere-of-influence crossing appears in the path as two points at the same time, one in each frame. The
          // one in the other frame is moved into the vessel's frame by the difference of the two bodies' global
          // positions (game ephemeris): that subtraction rounds at ~1 ulp of a barycentric coordinate (2e-6 m at
          // 1.4e10 m), so these points get 1e-5 m. A point in another body that is not at a crossing is a failure.
          const twin = path.some(q => q !== p && q.t === p.t && idOf(q.body) === g.body);
          if (!twin) { bodyMiss++; continue; }
          nB++;
          const shift = sub(gameBodyPos(idOf(p.body), p.t), gameBodyPos(g.body, p.t));
          worstB = Math.max(worstB, dist(g.rel.r, add(arr3(p.pos), shift)));
          // A4: the crossing is on the integrated path to within 1 ms: | |pos| - soi | / radial speed in the new frame
          const q = path.find(q => q.t === p.t && idOf(q.body) === g.body), b = SYSTEM.byId[g.body];
          const outer = q && SYSTEM.byId[idOf(p.body)].parent === b;    // exit: the boundary is the old body's sphere
          const ref0 = outer ? { pos: arr3(p.pos), vel: arr3(p.vel), soi: SYSTEM.byId[idOf(p.body)].soi } : { pos: arr3(q.pos), vel: arr3(q.vel), soi: b.soi };
          const rdot = Math.abs(R.dot(ref0.pos, ref0.vel)) / norm(ref0.pos);
          soiMiss = Math.max(soiMiss, Math.abs(norm(ref0.pos) - ref0.soi) / rdot);
          continue;
        }
        const d = dist(g.rel.r, arr3(p.pos));
        if (d > worst) { worst = d; worstT = p.t; }
        // the map path against the reference (1 % rule at each point, relative to the path's own body)
        const st = refAt.get(p.t);
        if (st) {
          const rr = N.refRel(st, ref.nb, ref.byId[idOf(p.body)]).r;
          const kep = R.keplerUV(c.r, c.v, sys.byId[c.body].gm, p.t - t0).r;
          const eff = dist(N.refRel(st, ref.nb, ref.byId[c.body]).r, kep);
          const e = dist(rr, arr3(p.pos));
          worstRef = Math.max(worstRef, e);
          if (e / tol1(eff) > worstRatio) { worstRatio = e / tol1(eff); worstAt = `at ${((p.t - t0) / 3600).toFixed(2)} h: |path - ref| ${e.toPrecision(3)} m, n-body part ${eff.toPrecision(3)} m`; }
        }
      }
      S.ok(`  every path point checked is in the body the vessel is in when it gets there (a crossing appears as two points)`, bodyMiss === 0, `${pick.length} points, ${nB} at a crossing, ${bodyMiss} in another body`);
      S.check(`  map path vs the path flown, ${pick.length} points over ${(span / 3600).toFixed(1)} h: worst position difference${Number.isFinite(worstT) ? ` (at ${((worstT - t0) / 3600).toFixed(2)} h)` : ''}`, 0, worst, 1e-6, { unit: 'm' });
      if (nB) {
        S.check(`  crossing points given in the other frame, moved into the vessel's frame`, 0, worstB, 1e-5, { unit: 'm' });
        S.check(`  A4: the crossing lies on the sphere of influence to within 1 ms of flight`, 0, soiMiss, 1e-3, { unit: 's' });
      }
      S.check(`  map path vs reference: worst |path - ref| / (1 % rule tolerance at that point)`, 0, worstRatio, 1, { note: `${worstAt}; largest |path - ref| ${worstRef.toPrecision(4)} m` });
      // stand-alone propagate() from the same start (the map preview and targeting use it; rails use the same stepper)
      if (S.ok('flight.js exports propagate() (core contract)', typeof F.propagate === 'function')) {
        const P = F.propagate(SYSTEM.byId[c.body], arrV(c.r), arrV(c.v), t0, t1, { samples: 64 });
        const end = P && (P.pos ? { body: idOf(P.body), r: arr3(P.pos) } : null);
        if (S.ok('  propagate() returns an end state', !!end && Number.isFinite(end.r[0]), P ? `endType ${P.endType}, t ${P.t}` : 'nothing')) {
          const g = gameState(w, ves, t1);
          const ok = end.body === g.body;
          S.ok('  propagate() ends in the body the flown vessel ends in', ok, `${end.body} vs ${g.body}`);
          // same stepper on the same grid (both start at t0): round-off, 1 micrometre
          if (ok) S.check(`  propagate() end vs the flown end, same start time`, 0, dist(end.r, g.rel.r), 1e-6, { unit: 'm' });
          const eff = effectSize(c, t0, t1, { rel: id => N.refRel(ref.end, ref.nb, ref.byId[id]) });
          S.check('  propagate() end vs reference (1 % rule)', 0, dist(end.r, N.refRel(ref.end, ref.nb, ref.byId[end.body]).r), tol1(eff), { unit: 'm' });
        }
      }
    }
  });
}

// ------------------------------------------------------------------------------------------ 16c agreement with conics
async function conics(S, long) {
  await guarded(S, async () => {
    // (1) one body alone: n-body rails must be the conic (A3), to round-off. A one-body system built from data; the
    //     star is at rest at the origin under C1. If the core refuses a one-body system, a second body of negligible
    //     mass far away is added and the expected difference is then its tide, which is computed and stated.
    const lamp = { id: 'lamp', name: 'Lamp', type: 'star', parent: null, radius: 1e8, gm: 5e17, rotPeriod: 400000, color: 0xffffff, seed: 7, sciMult: 1, spaceBorder: 1e9, surface: 'helion' };
    let S1 = null, note = 'one body';
    try { S1 = buildSystem({ star: 'lamp', home: 'lamp', bodies: [lamp] }); } catch (e) { S1 = null; note = String(e.message).slice(0, 80); }
    if (!S.ok('a one-body system builds from data', !!S1, note)) return;
    const R0 = lamp.radius, a = 5 * R0, e = 0.3, rp = a * (1 - e), vp = Math.sqrt(lamp.gm * (1 + e) / rp), inc = 20 * Math.PI / 180;
    const r0 = [rp, 0, 0], v0 = [0, vp * Math.sin(inc), -vp * Math.cos(inc)];
    const T = R.orbitPeriod(lamp.gm, a), orbits = long ? 10 : 2, t1 = T0 + orbits * T;
    const fly = mode => {
      const w = new World({ ut: T0 });
      // the gravity mode belongs to the SYSTEM (ephemeris and gravity) and the world (rails provider): set both
      F.setGravityMode(S1, mode, { world: w });
      if (mode === 'nbody') usedWorlds.push({ w, system: S1 });
      const ves = w.spawn(capsule(), { crew: ['Ada'], body: S1.byId.lamp, pos: arrV(r0), vel: arrV(v0) });
      const fl = flyAtRate(w, RAILS[RAILS.length - 1], t1);
      return { g: gameState(w, ves, t1), fl, mode: F.gravityMode(S1) };
    };
    let nb;
    try { nb = fly('nbody'); } catch (err) { S.ok('n-body rails in a one-body system run', false, String(err.message).slice(0, 120)); return; }
    S.ok('gravityMode reports n-body for that system', nb.mode === 'nbody', nb.mode);
    const cn = fly('conic');
    const kep = R.keplerUV(r0, v0, lamp.gm, t1 - T0);
    // Round-off bound: allow 10 ulp of |r| per step for up to 1,000 steps per orbit, adding up linearly:
    // 1e4 * 1.1e-16 = 1.1e-12 of |r| per orbit.
    const rmax = a * (1 + e), tol = 1.1e-12 * rmax * orbits;
    S.check(`one body, e 0.3, ${orbits} orbits at ${WARP_RATES[RAILS[RAILS.length - 1]]}x: n-body rails vs closed-form Kepler (reference)`, 0, dist(nb.g.rel.r, kep.r), tol, { unit: 'm', note: `round-off bound 1.1e-12 |r| per orbit` });
    S.check(`  same: n-body rails vs the game's own conic rails`, 0, dist(nb.g.rel.r, cn.g.rel.r), tol, { unit: 'm' });
    S.check(`  same: velocity, n-body rails vs Kepler`, 0, dist(nb.g.rel.v, kep.v), tol * Math.sqrt(lamp.gm / rp) / rp, { unit: 'm/s' });

    // (2) the stock system: how far the conic is from the n-body path, as information, with an estimate of its size.
    // Estimate: the largest tidal acceleration a_t = sum 2 GM_k r / d_k^3 over the other bodies, against the central
    // pull g, slides the vessel along its track by about (a_t / g) x 2 pi r per orbit (a change of mean motion of that
    // relative size). Order of magnitude only (inclination, the Sun's direction and the start phase set the factor).
    // switch the stock system back and check the conic ephemeris returns, to the bit
    const cases = [{ c: lowOrbit(), span: long ? DAY : 3 * 3600 }];
    if (long) cases.push({ c: highOrbit(), span: 3 * DAY });
    for (const { c, span } of cases) {
      const t1s = T0 + span;
      const { w, ves } = background(T0, c.body, c.r, c.v);
      flyAtRate(w, RAILS[RAILS.length - 1], t1s, 200);
      const g = gameState(w, ves, t1s);
      const kp = R.keplerUV(c.r, c.v, verda.gm, span);
      const ref = refRun(c, T0, t1s, { loose: false });
      const r = norm(c.r), gC = verda.gm / (r * r);
      const base = N.refSystemAt(sys, T0);
      let at = 0;
      for (const b of sys.bodies) if (b !== verda) { const d = dist(N.refGlobal(base.state, base.byId[b.id]).slice(0, 3), N.refGlobal(base.state, base.byId.verda).slice(0, 3)); at += 2 * b.gm * r / d ** 3; }
      const orbitsN = span / R.orbitPeriod(verda.gm, R.stateToElements(c.r, c.v, verda.gm).a);
      S.info(`${c.name}, ${(span / 3600).toFixed(0)} h: game n-body rails minus the game's conic (= Kepler)`, dist(g.rel.r, kp.r) / km, 'km', `reference: ${(dist(ref.rel('verda').r, kp.r) / km).toFixed(3)} km`);
      S.info(`  estimate (a_t / g) 2 pi r x orbits, a_t = ${at.toExponential(2)} m/s2, g = ${gC.toFixed(3)} m/s2, ${orbitsN.toFixed(1)} orbits`, at / gC * 2 * Math.PI * r * orbitsN / km, 'km');
    }
    restoreConic();
    const { CONIC_EPHEMERIS } = await import('../../js/core/ephemeris.js');
    const back = F.gravityMode(SYSTEM) === 'conic' && SYSTEM.byId.pell.ephemeris === CONIC_EPHEMERIS;
    const p = SYSTEM.byId.pell.globalPosAt(123456.5), q = CONIC_EPHEMERIS.globalPosAt(SYSTEM.byId.pell, 123456.5);
    S.ok('stock system switched back to conic: conic ephemeris again, Pell where the conic puts it (to the bit)', back && p.x === q.x && p.y === q.y && p.z === q.z, F.gravityMode(SYSTEM));
  });
}

// ------------------------------------------------------------------------------------------ 16d physics steps: coast and burn
/** Tidal acceleration on a vessel at x (relative to Verda) at time t: sum over the other bodies of the pull on the
 *  vessel minus the pull on Verda's centre. Body positions relative to Verda come from `bodiesAt(t)`. */
function tide(x, rel) {
  const out = [0, 0, 0];
  for (const { gm, d } of rel) {
    const q = sub(d, x), q3 = norm(q) ** 3, d3 = norm(d) ** 3;
    for (let k = 0; k < 3; k++) out[k] += gm * (q[k] / q3 - d[k] / d3);
  }
  return out;
}
async function physicsSteps(S, long) {
  await guarded(S, async () => {
    const c = lowOrbit();
    // (1) coast at the top physics-warp rate. The same flight in conic mode measures the leapfrog's own error E_lf; the
    // n-body part is (game n-body - game conic) against (reference - Kepler). Their difference must meet the 1 % rule;
    // the leapfrog errors of the two flights cancel except for a part of relative size (orbit change / r) ~ 1e-6,
    // so 1 % of E_lf is added to the floor. Two orbits: the circular low orbit, and the e = 0.9 orbit of 16a (the
    // same start the rails are checked on, so the physics step is a second witness for that case).
    // NB: the gravity mode is a property of the SYSTEM (ephemeris, gravity), so a conic flight needs the stock system
    // put back to conic first; conicWorld() does that.
    const idx = PHYSICS_WARP_MAX;
    for (const { c: cc, span } of [{ c, span: long ? 2 * R.orbitPeriod(verda.gm, norm(c.r)) : 600 }, { c: eccentric(), span: long ? 3600 : 1200 }]) {
      const t1 = T0 + span;
      const coast = mode => {
        const w = mode === 'nbody' ? nbodyWorld(T0) : conicWorld(T0);
        const ves = spawn(w, simpleShip(), 'verda', cc.r, cc.v);
        w.setWarp(idx);
        let calls = 0, off = 0;
        while (t1 - w.ut > 1e-9 && calls < 1e6) { if (w.warpIndex !== idx) { w.setWarp(idx); off++; } w.step(Math.min(2, t1 - w.ut) / WARP_RATES[w.warpIndex]); calls++; }
        return { g: gameState(w, ves, t1), off, onRails: ves.onRails };
      };
      const gc = coast('conic'), gn = coast('nbody');
      S.ok(`${cc.name}: coast at ${WARP_RATES[idx]}x stays under physics steps (not rails), both modes`, !gn.onRails && !gc.onRails && !gn.off && !gc.off);
      const ref = refRun(cc, T0, t1);
      const kep = R.keplerUV(cc.r, cc.v, verda.gm, span);
      const effRef = sub(ref.rel('verda').r, kep.r), effGame = sub(gn.g.rel.r, gc.g.rel.r);
      const Elf = dist(gc.g.rel.r, kep.r);
      S.info(`  coast ${span.toFixed(0)} s at ${WARP_RATES[idx]}x: leapfrog error in conic mode (game conic vs Kepler), E_lf`, Elf, 'm');
      S.info('  n-body part of the motion, reference (ref - Kepler)', norm(effRef), 'm');
      const tol = 0.01 * norm(effRef) + 0.01 * Elf + 1e-6;
      S.check(`  n-body part, game (n-body - conic) vs reference (ref - Kepler): 1 % rule (+1 % of E_lf)`, 0, dist(effGame, effRef), tol, { unit: 'm' });
      S.check('  reference soundness (rtol 1e-12 vs 1e-10), 1/10 of that tolerance', 0, dist(ref.end, ref.loose), 0.1 * tol, { unit: 'm' });
      S.info('  absolute: game n-body vs reference, relative to Verda', dist(gn.g.rel.r, ref.rel('verda').r), 'm', 'contains E_lf');
    }

    // (2) a burn at 1x. The tidal term's effect over a burn of length T is small (about a_t T^2 / 2), so it is checked
    // against its own prediction: the displacement delta(T) solved from the linearised equation
    //   delta'' = G(x(t)) delta + a_tide(x(t), t),   G = Verda's gravity gradient  mu / r^3 (3 r^ r^T - I),
    // along the path x(t) the game flew in conic mode (recorded every step), with every body's position relative to
    // Verda from the reference. What is left out is second order in delta / r (about 1e-8). Tolerance: 1 % of delta
    // plus 1e-6 m for rounding in two flights of a few thousand steps at |r| ~ 8e5 m (1e-6 m is ~1e4 ulps).
    const burnT = long ? 30 : 10, dtc = 0.02;
    const burn = mode => {
      const w = mode === 'nbody' ? nbodyWorld(T0) : conicWorld(T0);
      const ves = spawn(w, simpleShip(), 'verda', c.r, c.v);
      ves.ctrl.sas = true; ves.ctrl.throttle = 1;
      w.stage();
      const fuel0 = ves.partList.reduce((s, p) => s + (p.res.fuel || 0), 0);
      const track = [{ t: w.ut, x: A(ves.pos) }];
      while (w.ut < T0 + burnT - 1e-9) { w.step(Math.min(dtc, T0 + burnT - w.ut)); track.push({ t: w.ut, x: A(ves.pos) }); }
      const fuel1 = ves.partList.reduce((s, p) => s + (p.res.fuel || 0), 0);
      return { g: gameState(w, ves, T0 + burnT), track, used: fuel0 - fuel1, ut: w.ut };
    };
    const bc = burn('conic'), bn = burn('nbody');
    S.ok(`burn ${burnT} s at 1x happened in both modes (propellant used)`, bn.used > 0 && bc.used > 0 && Math.abs(bn.used - bc.used) < 1e-9 * bc.used, `${bc.used.toFixed(2)} kg conic, ${bn.used.toFixed(2)} kg n-body`);
    // bodies relative to Verda along the burn, every second, linear in between (Pell moves 9 km in a second along a
    // 12,500 km circle: 0.3 m off the chord, a 2e-8 change in its tide)
    const ts = []; for (let t = T0 + 1; t < T0 + burnT; t += 1) ts.push(t);
    const bref = N.refParticles(sys, T0, [], T0 + burnT, { sampleTimes: ts });
    const snaps = [{ t: T0, state: bref.start }, ...bref.samples, { t: T0 + burnT, state: bref.end }];
    const iv = bref.byId.verda;
    const relAt = t => {
      let k = 0; while (k + 1 < snaps.length - 1 && snaps[k + 1].t <= t) k++;
      const s0 = snaps[k], s1 = snaps[k + 1], f = (t - s0.t) / (s1.t - s0.t);
      const out = [];
      for (const b of sys.bodies) {
        const j = bref.byId[b.id]; if (j === iv) continue;
        const d0 = sub(N.refGlobal(s0.state, j), N.refGlobal(s0.state, iv)), d1 = sub(N.refGlobal(s1.state, j), N.refGlobal(s1.state, iv));
        out.push({ gm: b.gm, d: [0, 1, 2].map(q => d0[q] + f * (d1[q] - d0[q])) });
      }
      return out;
    };
    // linearised equation by velocity Verlet on the recorded grid
    let dl = [0, 0, 0], dv = [0, 0, 0];
    const acc = (i, d) => {
      const x = bc.track[i].x, r = norm(x), u = R.scale(x, 1 / r), k = verda.gm / r ** 3, ud = R.dot(u, d);
      const at = tide(x, relAt(bc.track[i].t));
      return [0, 1, 2].map(q => k * (3 * u[q] * ud - d[q]) + at[q]);
    };
    let a0 = acc(0, dl);
    for (let i = 0; i + 1 < bc.track.length; i++) {
      const h = bc.track[i + 1].t - bc.track[i].t;
      dv = add(dv, R.scale(a0, h / 2)); dl = add(dl, R.scale(dv, h));
      a0 = acc(i + 1, dl); dv = add(dv, R.scale(a0, h / 2));
    }
    const dGame = sub(bn.g.rel.r, bc.g.rel.r);
    S.info(`burn ${burnT} s: predicted tidal displacement |delta(T)| (linearised, reference bodies)`, norm(dl), 'm');
    S.check(`  game (n-body - conic) displacement vs the prediction: 1 % + 1e-6 m`, 0, dist(dGame, dl), 0.01 * norm(dl) + 1e-6, { unit: 'm', note: `game ${norm(dGame).toExponential(3)} m` });
    S.check(`  same, velocity`, 0, dist(sub(bn.g.rel.v, bc.g.rel.v), dv), 0.01 * norm(dv) + 1e-8, { unit: 'm/s', note: `predicted ${norm(dv).toExponential(3)} m/s` });
  });
}

// ------------------------------------------------------------------------------------------ 16e Lagrange points
async function lagrange(S, long) {
  await guarded(S, async () => {
    const base = N.refSystemAt(sys, T0);
    const ip = base.byId.verda, is = base.byId.pell;
    const mu = base.gms[is] / (base.gms[ip] + base.gms[is]);
    const Tp = R.TAU * Math.sqrt(pell.elements.a ** 3 / (verda.gm + pell.gm));
    const periods = long ? 20 : 2, per = 20;
    const t1 = T0 + periods * Tp;
    const ts = Array.from({ length: periods * per - 1 }, (_, i) => T0 + (i + 1) * Tp / per);
    S.info('Verda-Pell mass ratio (L4 stable below 0.0385) / linear libration period, Pell periods', `${mu.toFixed(5)} / ${N.cr3bpTadpolePeriod(mu).toFixed(4)}`);
    // reference soundness: the isolated pair (no Sun, no other moons), a 1 degree tadpole: its period must be the
    // linear theory's. Departure from linear theory is O(amplitude^2) ~ 3e-4; reading the period from interpolated
    // crossings at 1/40-period sampling over ~7 cycles adds < 1e-3. Tolerance 1 %.
    {
      const two = Float64Array.from([...N.refGlobal(base.state, ip), ...N.refGlobal(base.state, is)]);
      const L = N.refLagrangeState(two, [base.gms[ip], base.gms[is]], 0, 1, 'L4', { angleDeg: 61 });
      const t20 = 20 * Tp, tss = Array.from({ length: 20 * 40 - 1 }, (_, i) => (i + 1) * Tp / 40);
      const run = N.refPropagate([base.gms[ip], base.gms[is], 0], Float64Array.from([...two, ...L]), 0, t20, { sampleTimes: tss, rtol: 1e-12 });
      const ph = run.samples.map(s => N.refPairCoords(N.refGlobal(s.state, 0), N.refGlobal(s.state, 1), N.refGlobal(s.state, 2)).phi);
      const lib = N.refLibration(run.samples.map(s => s.t / Tp), ph);
      S.check('reference soundness: Verda and Pell alone, 1 deg tadpole, libration period vs linear theory', N.cr3bpTadpolePeriod(mu), lib.period, 0.01, { rel: true, unit: 'Pell periods', note: `amplitude ${lib.amplitude.toFixed(3)} deg` });
    }
    const runs = [
      { name: 'L4 exactly', which: 'L4', angle: 60 },
      { name: 'L4 + 10 deg (a tadpole start, as the scenario)', which: 'L4', angle: 70 },
    ];
    for (const rn of runs) {
      const Ls = N.refLagrangeState(base.state, base.gms, ip, is, rn.which, { angleDeg: rn.angle });
      const start = { body: 'verda', r: sub(Ls.slice(0, 3), N.refGlobal(base.state, ip).slice(0, 3)), v: sub(Ls.slice(3), N.refGlobal(base.state, ip).slice(3)) };
      const ref = N.refParticles(sys, T0, [start], t1, { sampleTimes: ts });
      const refPhi = [], refRho = [];
      for (const s of [...ref.samples, { t: t1, state: ref.end }]) { const q = N.refPairCoords(N.refGlobal(s.state, ip), N.refGlobal(s.state, is), N.refGlobal(s.state, ref.nb)); refPhi.push(q.phi); refRho.push(q.rho); }
      const tt = [...ts, t1].map(t => (t - T0) / Tp);
      const lr = N.refLibration(tt, refPhi);
      const bounded = phis => phis.every(p => p > 0 && p < 180);
      const rhoOk = rhos => rhos.every(r => Math.abs(r - 1) < 0.2);
      S.ok(`reference, ${rn.name}, ${periods} Pell periods in the full system: stays on a tadpole (angle from Pell within 0..180 deg, distance from Verda within 20 % of Pell's)`, bounded(refPhi) && rhoOk(refRho), `angle ${lr.min.toFixed(2)}..${lr.max.toFixed(2)} deg, rho ${Math.min(...refRho).toFixed(3)}..${Math.max(...refRho).toFixed(3)}`);
      S.info(`  reference libration: amplitude / period`, `${lr.amplitude.toFixed(3)} deg / ${Number.isFinite(lr.period) ? lr.period.toFixed(3) : 'under 2 crossings'}`, 'Pell periods');
      // the game: the same start, rails in the background, sampled at the same times
      const { w, ves } = background(T0, 'verda', start.r, start.v);
      const gPhi = [], gRho = [];
      let worst = 0, worstRatio = 0;
      for (let k = 0; k < tt.length; k++) {
        const t = T0 + tt[k] * Tp;
        flyAtRate(w, RAILS[RAILS.length - 1], t, 20);
        const g = gameState(w, ves, t);
        const P = [...gameBodyPos('verda', t), ...A(SYSTEM.byId.verda.globalVelAt(t))], Sx = [...gameBodyPos('pell', t), ...A(SYSTEM.byId.pell.globalVelAt(t))];
        const q = N.refPairCoords(P, Sx, g.global);
        gPhi.push(q.phi); gRho.push(q.rho);
        const st = k < ref.samples.length ? ref.samples[k].state : ref.end;
        const e = dist(g.global, N.refGlobal(st, ref.nb).slice(0, 3));
        const eff = dist(N.refRel(st, ref.nb, ip).r, R.keplerUV(start.r, start.v, verda.gm, t - T0).r);
        worst = Math.max(worst, e); worstRatio = Math.max(worstRatio, e / tol1(eff));
      }
      const lg = N.refLibration(tt, gPhi);
      S.ok(`  game rails, ${rn.name}: stays on a tadpole (same test)`, bounded(gPhi) && rhoOk(gRho), `angle ${lg.min.toFixed(2)}..${lg.max.toFixed(2)} deg`);
      S.info(`  game libration: amplitude / period`, `${lg.amplitude.toFixed(3)} deg / ${Number.isFinite(lg.period) ? lg.period.toFixed(3) : 'under 2 crossings'}`, 'Pell periods');
      // 1 % rule on the libration itself: the amplitude IS n-body motion (the conic has none)
      S.check(`  libration amplitude, game vs reference (1 %)`, lr.amplitude, lg.amplitude, 0.01, { rel: true, unit: 'deg' });
      if (Number.isFinite(lr.period) && Number.isFinite(lg.period)) S.check(`  libration period, game vs reference (1 %)`, lr.period, lg.period, 0.01, { rel: true, unit: 'Pell periods' });
      S.check(`  position, game vs reference, every sample: worst |game - ref| / (1 % rule tolerance)`, 0, worstRatio, 1, { note: `worst ${(worst / km).toFixed(3)} km` });
    }
    // what the Sun and the other moons do at L4: the same exact-L4 start with Verda and Pell alone
    {
      const two = Float64Array.from([...N.refGlobal(base.state, ip), ...N.refGlobal(base.state, is)]);
      const L = N.refLagrangeState(two, [base.gms[ip], base.gms[is]], 0, 1, 'L4');
      const tss = ts.map(t => t - T0);
      const run = N.refPropagate([base.gms[ip], base.gms[is], 0], Float64Array.from([...two, ...L]), 0, t1 - T0, { sampleTimes: tss, rtol: 1e-12 });
      const ph = run.samples.map(s => N.refPairCoords(N.refGlobal(s.state, 0), N.refGlobal(s.state, 1), N.refGlobal(s.state, 2)).phi);
      const lib = N.refLibration(run.samples.map(s => s.t / Tp), ph);
      S.info('  reference, exact L4 with Verda and Pell alone: libration amplitude (what the rest of the system adds is the difference)', lib.amplitude, 'deg');
    }
    // L1: drifts away. Leaving = more than 0.05 Pell distances from the instantaneous L1. The time is read by
    // interpolating log(distance) between samples (1/200 period). Tolerance on the game's time: the drift grows as
    // exp(lambda n t); a game that keeps the drift to 1 % (the 1 % rule) shifts the time by 0.01 / (2 pi lambda) periods.
    {
      const L1s = N.refLagrangeState(base.state, base.gms, ip, is, 'L1');
      const start = { body: 'pell', r: sub(L1s.slice(0, 3), N.refGlobal(base.state, is).slice(0, 3)), v: sub(L1s.slice(3), N.refGlobal(base.state, is).slice(3)) };
      const Lp = N.cr3bpLagrange(mu), xL1 = Lp.L1[0] + mu;
      const x = Lp.L1[0], c2 = (1 - mu) / Math.abs(x + mu) ** 3 + mu / Math.abs(x - 1 + mu) ** 3;
      const lam = Math.sqrt((c2 - 2 + Math.sqrt(9 * c2 * c2 - 8 * c2)) / 2);
      const span1 = 1.0 * Tp, n1 = 200;
      const tl = Array.from({ length: n1 - 1 }, (_, i) => T0 + (i + 1) * span1 / n1);
      const ref = N.refParticles(sys, T0, [start], T0 + span1, { sampleTimes: tl });
      const dRef = [...ref.samples, { t: T0 + span1, state: ref.end }].map(s => { const q = N.refPairCoords(N.refGlobal(s.state, ip), N.refGlobal(s.state, is), N.refGlobal(s.state, ref.nb)); return Math.hypot(q.x - xL1, q.y, q.z); });
      const tAll = [...tl, T0 + span1];
      const leaveTime = ds => { for (let i = 1; i < ds.length; i++) if (ds[i] > 0.05) { const a = Math.log(ds[i - 1]), b = Math.log(ds[i]); return ((tAll[i - 1] + (Math.log(0.05) - a) / (b - a) * (tAll[i] - tAll[i - 1])) - T0) / Tp; } return null; };
      const tr = leaveTime(dRef);
      S.ok('reference: a particle placed at L1 (in the full system) leaves within one Pell period', tr !== null, tr !== null ? `after ${tr.toFixed(4)} periods` : 'never');
      const { w, ves } = background(T0, 'pell', start.r, start.v);
      const dG = [];
      for (const t of tAll) {
        flyAtRate(w, RAILS[RAILS.length - 1], t, 20);
        const g = gameState(w, ves, t);
        const q = N.refPairCoords([...gameBodyPos('verda', t), ...A(SYSTEM.byId.verda.globalVelAt(t))], [...gameBodyPos('pell', t), ...A(SYSTEM.byId.pell.globalVelAt(t))], g.global);
        dG.push(Math.hypot(q.x - xL1, q.y, q.z));
      }
      const tg = leaveTime(dG);
      S.ok('game rails: the same particle leaves within one Pell period', tg !== null, tg !== null ? `after ${tg.toFixed(4)} periods` : 'never');
      if (tr !== null && tg !== null) S.check('  time it leaves, game vs reference', tr, tg, 0.01 / (2 * Math.PI * lam), { unit: 'Pell periods', note: `lambda ${lam.toFixed(3)}: 1 % in the drift` });
    }
    S.info('Helion-Thal fallback (spec D1)', 'not needed', '', 'the Sun does not break the Verda-Pell tadpole: see the rows above');
  });
}

// ------------------------------------------------------------------------------------------ 16f targeting
// Contract (docs/NBODY_FLIGHT.md C1-C2, and js/core/nbody/targeting.js):
//   refineNode(vessel, node, target: Body, { world, periapsis: altitude m }) ->
//     { converged: bool, iterations: k, miss: m (|achieved - asked| on the game's own numeric path), reason: string }
// and only node.dv { prograde, normal, radial } changes, and only when converged (basis prograde = v^,
// normal = (r x v)^, radial = prograde x normal).
// Judged: converges in at most 12 iterations on the fixed cases; the periapsis the reference finds for the refined
// node is the one asked for within the claimed miss + 1 km (1 % of the ~100 km that n-body gravity moves the periapsis
// of this transfer, section 4b); a claimed miss agrees with the reference's to 1 km; a case that cannot be met is not
// reported as converged.
async function targeting(S) {
  let T = null, err = null;
  try { T = await import('../../js/core/nbody/targeting.js'); } catch (e) { err = e; }
  if (!T) { S.info('targeting not built yet', String((err && err.code) || err).slice(0, 60), '', 'js/core/nbody/targeting.js is missing: group 16f skipped'); return; }
  const refine = T.refineNode || Object.values(T).find(f => typeof f === 'function' && /refine/i.test(f.name));
  if (!S.ok('targeting.js exports refineNode (the contract this check assumes)', typeof refine === 'function', `exports: ${Object.keys(T).join(', ')}`)) return;
  await guarded(S, async () => {
    const r1 = verda.radius + 120e3, vc = R.circularSpeed(verda.gm, r1);
    const cases = [
      { target: 'pell', pe: 100e3 }, { target: 'pell', pe: 500e3 }, { target: 'ost', pe: 100e3 },
      { target: 'pell', pe: 5e7, impossible: true },      // beyond Pell's sphere of influence (2,503 km): cannot be met
    ];
    for (const cs of cases) {
      const w = nbodyWorld(T0);
      const ves = spawn(w, simpleShip(), 'verda', [r1, 0, 0], [0, 0, -vc]);
      const plan = AP.planHohmannToMoon(w, ves, SYSTEM.byId[cs.target], { periapsis: Math.min(cs.pe, 2e6) });
      const label = `${cs.target} periapsis ${(cs.pe / km).toFixed(0)} km`;
      if (!S.ok(`${label}: conic plan to start from`, !!plan)) continue;
      let res;
      try { res = refine(ves, plan.node, SYSTEM.byId[cs.target], { world: w, periapsis: cs.pe }); } catch (e) { S.ok(`${label}: refineNode runs`, false, String(e.message).slice(0, 120)); continue; }
      if (!S.ok(`${label}: refineNode returns a report`, !!res && typeof res.converged === 'boolean', JSON.stringify(res && { converged: res.converged, iterations: res.iterations }))) continue;
      S.check(`${label}: iterations`, 0, res.iterations, 12, { note: res.converged ? `converged, miss ${res.miss}` : `not converged: ${res.reason}` });
      // the reference flies the refined node: the vessel coasts from T0 to the node (reference), the burn is applied
      // as an impulse in the node basis, and the closest approach to the target is found
      const node = plan.node, tn = node.t;
      const pre = refRun({ body: 'verda', r: [r1, 0, 0], v: [0, 0, -vc] }, T0, tn, { loose: false }).rel('verda');
      const pro = R.unit(pre.v), nrm = R.unit(R.cross(pre.r, pre.v)), rad = R.cross(pro, nrm);
      const dv = add(add(R.scale(pro, node.dv.prograde || 0), R.scale(nrm, node.dv.normal || 0)), R.scale(rad, node.dv.radial || 0));
      const start = { body: 'verda', r: pre.r, v: add(pre.v, dv) };
      const cl = refClosest(start, tn, tn + 3 * DAY, cs.target, 20);
      const alt = cl.d - sys.byId[cs.target].radius;
      if (cs.impossible) {
        S.ok(`${label}: not claimed as met unless the reference agrees`, !res.converged || Math.abs(alt - cs.pe) <= (res.miss || 0) + 1000, `reference closest approach altitude ${(alt / km).toFixed(1)} km${res.converged ? '' : '; reason: ' + res.reason}`);
        if (!res.converged) S.ok(`${label}: says why it did not converge`, typeof res.reason === 'string' && res.reason.length > 0, res.reason);
        continue;
      }
      S.ok(`${label}: converges`, res.converged, res.converged ? '' : res.reason);
      if (res.converged) {
        S.check(`${label}: periapsis the reference finds for the refined node vs asked (claimed miss + 1 km)`, cs.pe, alt, (Number.isFinite(res.miss) ? Math.abs(res.miss) : 0) + 1000, { unit: 'm' });
        if (Number.isFinite(res.miss)) S.check(`${label}: claimed miss vs the reference's miss`, Math.abs(alt - cs.pe), Math.abs(res.miss), 1000, { unit: 'm' });
      }
    }
  });
}

export const groups = [
  { name: '16a. N-body flight: rails vs reference at every rails warp rate', fast: true, run: (S, long) => railsVsReference(S, long) },
  { name: '16b. N-body flight: map path and propagate() vs the path flown', fast: true, run: (S, long) => mapPath(S, long) },
  { name: '16c. N-body flight: agreement with conics', fast: true, run: (S, long) => conics(S, long) },
  { name: '16d. N-body flight: physics steps with the tidal term (coast and burn)', fast: true, run: (S, long) => physicsSteps(S, long) },
  { name: '16e. N-body flight: Lagrange points L4 and L1 in the full system', fast: true, run: (S, long) => lagrange(S, long) },
  { name: '16f. N-body flight: targeting by iteration', fast: true, run: S => targeting(S) },
];
