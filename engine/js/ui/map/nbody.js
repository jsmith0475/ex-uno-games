// Starwright — map paths in n-body gravity (docs/NBODY_FLIGHT.md, B1 to B4). Pure maths on Vector3: no DOM.
//
// In n-body mode the map does not draw conics. It draws the vessel's path as the numeric integration gives it,
// sampled at most MAX_POINTS times, and draws each maneuver node's preview by integrating from the end of the burn
// as the game flies it (a finite burn that starts before the node: js/core/nbody/targeting.js flownBurn), or from the
// node with the burn applied as an impulse when that burn cannot be modelled (the preview then says so). The samples are turned into "numeric curves" that look to js/ui/mapview.js like its
// conic curves, with time standing in for the anomaly:
//
//   curve = { num: true, body, patch: { tStart, tEnd, body, endType, nextBody, orbit }, o (osculating orbit at the
//             curve's start), A0 = tStart, A1 = tEnd, full: false, ts, ps, vs (Float64Arrays), rmax }
//
//   isNBody(system)                         true when the system flies in n-body gravity
//   pathHorizon(orbit)                      seconds of path to predict: 1.5 osculating periods, at most 60 days
//   basePath(world, v, ut)                  → { chain, t0, t1, endType } the vessel's own path (rails cache or propagate)
//   nodePath(body, r, v, dv, t)             → { chain, ... } the path after an impulse dv = {prograde, normal, radial}
//   flownNodePath(world, v, node, ut, host) → { chain, ..., flown, note } the path after the node's burn as the game's
//                                             executor flies it (targeting.js flownBurn: the state at cut-off), so the
//                                             preview shows what "Refine node" aimed at; the impulse from `host` (the
//                                             state on the drawn path at node.t) when the burn cannot be modelled
//   curvesFromSamples(samples, endType)     samples [{ t, body, pos, vel }] → [curve], one per body
//   numPoint(c, t, out3) / numState(c, t)   Hermite interpolation on a curve (position in the curve body's frame)
//   numApsides(c, tFrom)                    → { ap: {t, r} | null, pe: {t, r} | null } first extrema of the distance
//   stateMatches(c, t, pos, vel)            does the cached path still go through this state? (cache check, B2)
//
// The core contract (js/core/nbody/flight.js): gravityMode(system), propagate(body, pos, vel, t0, t1, opts),
// world.trajectory.path(vessel, t0, t1, maxPoints).
import { Vector3 } from '../../lib/three.module.min.js';
import { Orbit } from '../../core/orbit.js';
import { maneuverBasis } from '../../core/trajectory.js';
import * as NBF from '../../core/nbody/flight.js';
import { flownBurn } from '../../core/nbody/targeting.js';

export const MAX_POINTS = 4000;
export const MAX_HORIZON = 60 * 86400;
const PREVIEW_POINTS = 2000;

export function isNBody(system) {
  try { return typeof NBF.gravityMode === 'function' && NBF.gravityMode(system) === 'nbody'; } catch { return false; }
}

export function pathHorizon(orbit) {
  const P = orbit && Number.isFinite(orbit.period) && orbit.period > 0 ? orbit.period : Infinity;
  return Math.min(1.5 * P, MAX_HORIZON);
}

const v3 = o => (o instanceof Vector3 ? o : new Vector3(o.x, o.y, o.z));

/** Why a sampled path stopped short of t1: 'impact' / 'atmo' from the last sample's height, else null. */
function inferEnd(samples, t1) {
  const last = samples[samples.length - 1];
  if (!last || last.t >= t1 - 1e-3) return null;
  const b = last.body, r = Math.hypot(last.pos.x, last.pos.y, last.pos.z);
  if (b.atmo && r <= b.radius + b.atmo.height + 1) return 'atmo';
  if (r <= b.radius + Math.max(1, (b.maxElevation || 0) + 1)) return 'impact';
  return null;
}

/** The highlighted vessel's predicted path from `ut`: from the rails integration when it is on rails (one source of
 *  truth with the rails themselves), else a stand-alone propagation of its current state with the same stepper. */
export function basePath(world, v, ut) {
  const o = v.getOrbit(ut);
  const t1 = ut + pathHorizon(o);
  let samples = null, endType = null;
  const tr = world && world.trajectory;
  if (v.onRails && tr && typeof tr.path === 'function') {
    samples = tr.path(v, ut, t1, MAX_POINTS);
    endType = inferEnd(samples, t1);
  } else {
    const res = NBF.propagate(v.body, v3(v.pos), v3(v.vel), ut, t1, { samples: MAX_POINTS });
    samples = res.samples || [];
    endType = normEnd(res.endType);
  }
  return { chain: curvesFromSamples(samples, endType), t0: ut, t1, endType };
}

/** propagate's endType in the map's words: 'impact' | 'atmo' | null (ran to t1 or stopped for another reason). */
function normEnd(e) {
  if (!e) return null;
  const s = String(e).toLowerCase();
  if (s.indexOf('impact') >= 0 || s === 'surface' || s === 'ground') return 'impact';
  if (s.indexOf('atmo') >= 0) return 'atmo';
  return null;
}

/** The path after an impulsive burn at time t from state (r, v) about `body`. */
export function nodePath(body, r, v, dv, t) {
  const b = maneuverBasis(r, v);
  const vel = v.clone().addScaledVector(b.prograde, dv.prograde || 0).addScaledVector(b.normal, dv.normal || 0).addScaledVector(b.radial, dv.radial || 0);
  let o = null; try { o = Orbit.fromState(r, vel, body.gm, t); } catch { o = null; }
  const t1 = t + pathHorizon(o);
  const res = NBF.propagate(body, r.clone(), vel, t, t1, { samples: PREVIEW_POINTS });
  return { chain: curvesFromSamples(res.samples || [], normEnd(res.endType)), t0: t, t1, endType: normEnd(res.endType), basis: b };
}

/**
 * The path after `node`'s burn as the game's executor flies it: targeting.js flownBurn gives the state at cut-off (the
 * burn starts half its delta-v before node.t; earlier nodes are taken as impulses, as refineNode takes them), and the
 * coast is propagated from there. When flownBurn cannot model the burn (no engine that can give it, another node inside
 * it, the vessel does not reach the node, or the burn is already under way) the preview falls back to the impulse at
 * node.t from `host` ({ body, r, v }: the state on the drawn path there) and `note` says why.
 * → { chain, t0, t1, endType, basis, flown: true | false, note: null | string, burnStart, burnEnd }
 */
export function flownNodePath(world, vessel, node, ut, host) {
  let fb = null, why = null;
  if (node.rem) why = 'burn under way';
  else {
    try { fb = flownBurn(vessel, node, { world, ut }); } catch (err) { fb = { error: (err && err.message) || 'error' }; }
    if (!fb) why = 'no answer';
    else if (fb.error) why = fb.error;
    else if (fb.burn !== 'finite') why = fb.note || 'burn taken as an impulse';
  }
  if (why) {
    const res = nodePath(host.body, host.r, host.v, node.dv, node.t);
    return { ...res, flown: false, note: why, burnStart: node.t, burnEnd: node.t };
  }
  const pos = v3(fb.pos).clone(), vel = v3(fb.vel).clone();
  let o = null; try { o = Orbit.fromState(pos, vel, fb.body.gm, fb.t); } catch { o = null; }
  const t1 = fb.t + pathHorizon(o);
  const res = NBF.propagate(fb.body, pos, vel, fb.t, t1, { samples: PREVIEW_POINTS });
  const endType = normEnd(res.endType);
  return { chain: curvesFromSamples(res.samples || [], endType), t0: fb.t, t1, endType, basis: maneuverBasis(host.r, host.v), flown: true, note: null,
    burnStart: fb.t0, burnEnd: fb.t };
}

/**
 * The integrator's nodes are a fixed number per orbit (about 32), too far apart to draw from directly. Between two
 * nodes the path is filled in with the exact two-body motion of the first node's osculating orbit plus a cubic
 * correction that makes it arrive at the second node with its position and velocity (that correction is the pull of
 * the other bodies over the step, which a cubic follows closely), to about one point every two degrees round the
 * body. The total stays under `cap` points.
 */
const STEP_ANGLE = 2 * Math.PI / 180;
export function densify(samples, cap = MAX_POINTS) {
  const n = samples.length;
  if (n < 2) return samples.slice();
  const subs = new Int32Array(n - 1);
  let total = n;
  for (let k = 0; k < n - 1; k++) {
    const a = samples[k], b = samples[k + 1];
    if (a.body !== b.body || !(b.t > a.t)) continue;
    const ra = Math.hypot(a.pos.x, a.pos.y, a.pos.z), rb = Math.hypot(b.pos.x, b.pos.y, b.pos.z);
    const c = (a.pos.x * b.pos.x + a.pos.y * b.pos.y + a.pos.z * b.pos.z) / (ra * rb || 1);
    const ang = Math.acos(Math.max(-1, Math.min(1, c)));
    subs[k] = Math.min(64, Math.max(1, Math.ceil(ang / STEP_ANGLE)));
    total += subs[k] - 1;
  }
  const scale = total > cap ? (cap - n) / Math.max(1, total - n) : 1;
  const out = [];
  for (let k = 0; k < n - 1; k++) {
    const a = samples[k], b = samples[k + 1];
    out.push(a);
    const m = subs[k] > 1 ? Math.max(1, Math.round(1 + (subs[k] - 1) * scale)) : 1;
    if (m <= 1) continue;
    let oa = null;
    try { oa = Orbit.fromState(v3(a.pos), v3(a.vel), a.body.gm, a.t); } catch { oa = null; }
    if (!oa) continue;
    const h = b.t - a.t, end = oa.stateAt(b.t);
    const dp = new Vector3(b.pos.x, b.pos.y, b.pos.z).sub(end.r), dv = new Vector3(b.vel.x, b.vel.y, b.vel.z).sub(end.v);       // what the other bodies did over the step
    for (let j = 1; j < m; j++) {
      const w = j / m, t = a.t + h * w, st = oa.stateAt(t);
      const h01 = w * w * (3 - 2 * w), h11 = w * w * (w - 1);
      const d01 = 6 * w * (1 - w) / h, d11 = w * (3 * w - 2);
      out.push({ t, body: a.body, pos: st.r.addScaledVector(dp, h01).addScaledVector(dv, h11 * h), vel: st.v.addScaledVector(dp, d01).addScaledVector(dv, d11) });
    }
  }
  out.push(samples[n - 1]);
  return out;
}

export function curvesFromSamples(samples, endType = null) {
  samples = densify(samples);
  const out = [];
  let i = 0;
  // samples that share a time (a frame change at a boundary) are kept in both curves
  while (i < samples.length) {
    const body = samples[i].body;
    let j = i;
    while (j + 1 < samples.length && samples[j + 1].body === body) j++;
    const n = j - i + 1;
    if (n >= 2) {
      const ts = new Float64Array(n), ps = new Float64Array(n * 3), vs = new Float64Array(n * 3);
      let rmax = 0, rmin = Infinity;
      for (let k = 0; k < n; k++) {
        const s = samples[i + k];
        ts[k] = s.t;
        ps[k * 3] = s.pos.x; ps[k * 3 + 1] = s.pos.y; ps[k * 3 + 2] = s.pos.z;
        vs[k * 3] = s.vel.x; vs[k * 3 + 1] = s.vel.y; vs[k * 3 + 2] = s.vel.z;
        const r = Math.hypot(s.pos.x, s.pos.y, s.pos.z);
        if (r > rmax) rmax = r; if (r < rmin) rmin = r;
      }
      const next = j + 1 < samples.length ? samples[j + 1].body : null;
      const last = j + 1 >= samples.length;
      const end = next ? (next === body.parent ? 'exit' : 'enter') : (last ? endType : null);
      let o = null;
      try { o = Orbit.fromState(v3(samples[i].pos), v3(samples[i].vel), body.gm, ts[0]); } catch { o = null; }
      const patch = { body, tStart: ts[0], tEnd: ts[n - 1], endType: end, nextBody: next, orbit: o, numeric: true };
      out.push({ num: true, body, patch, o, A0: ts[0], A1: ts[n - 1], full: false, M0: 0, ts, ps, vs, rmax, rmin });
    }
    i = j + 1;
  }
  return out;
}

/** Index k with ts[k] <= t < ts[k+1] (clamped). */
function seek(ts, t) {
  let lo = 0, hi = ts.length - 1;
  if (t <= ts[0]) return 0;
  if (t >= ts[hi]) return hi - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
  return lo;
}

/** Position on the curve at time t (cubic Hermite from the sampled positions and velocities), body frame. */
export function numPoint(c, t, out) {
  const ts = c.ts, ps = c.ps, vs = c.vs;
  const k = seek(ts, t), h = ts[k + 1] - ts[k];
  const s = h > 0 ? Math.min(1, Math.max(0, (t - ts[k]) / h)) : 0;
  const s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  const a = k * 3, b = a + 3;
  for (let i = 0; i < 3; i++) out[i] = h00 * ps[a + i] + h10 * h * vs[a + i] + h01 * ps[b + i] + h11 * h * vs[b + i];
  return out;
}
/** { r, v } (Vector3) on the curve at time t. */
export function numState(c, t) {
  const ts = c.ts, ps = c.ps, vs = c.vs;
  const k = seek(ts, t), h = ts[k + 1] - ts[k];
  const s = h > 0 ? Math.min(1, Math.max(0, (t - ts[k]) / h)) : 0;
  const s2 = s * s;
  const d00 = (6 * s2 - 6 * s) / (h || 1), d10 = 3 * s2 - 4 * s + 1, d01 = (-6 * s2 + 6 * s) / (h || 1), d11 = 3 * s2 - 2 * s;
  const p = numPoint(c, t, [0, 0, 0]);
  const a = k * 3, b = a + 3, vv = [0, 0, 0];
  for (let i = 0; i < 3; i++) vv[i] = d00 * ps[a + i] + d10 * vs[a + i] + d01 * ps[b + i] + d11 * vs[b + i];
  return { r: new Vector3(p[0], p[1], p[2]), v: new Vector3(vv[0], vv[1], vv[2]) };
}

/** First maximum and minimum of the distance from the body after tFrom (true apsides of the numeric path). */
export function numApsides(c, tFrom = -Infinity) {
  const ts = c.ts, ps = c.ps, n = ts.length;
  const r = i => Math.hypot(ps[i * 3], ps[i * 3 + 1], ps[i * 3 + 2]);
  let ap = null, pe = null;
  if (!(c.rmax - c.rmin > 1e-5 * (c.rmax + c.rmin))) return { ap, pe };      // round: no apsides to speak of (as for conics)
  for (let i = 1; i < n - 1 && (!ap || !pe); i++) {
    if (ts[i] < tFrom) continue;
    const a = r(i - 1), b = r(i), d = r(i + 1);
    if (!ap && b > a && b >= d) ap = refine(c, ts[i - 1], ts[i + 1], 1);
    else if (!pe && b < a && b <= d) pe = refine(c, ts[i - 1], ts[i + 1], -1);
  }
  return { ap, pe };
}
const _q = [0, 0, 0];
function refine(c, a, b, sign) {
  const f = t => { numPoint(c, t, _q); return sign * Math.hypot(_q[0], _q[1], _q[2]); };
  const g = 0.3819660112501051;
  let x1 = a + g * (b - a), x2 = b - g * (b - a), f1 = f(x1), f2 = f(x2);
  for (let i = 0; i < 40 && b - a > 1e-3; i++) {
    if (f1 > f2) { b = x2; x2 = x1; f2 = f1; x1 = a + g * (b - a); f1 = f(x1); }
    else { a = x1; x1 = x2; f1 = f2; x2 = b - g * (b - a); f2 = f(x2); }
  }
  const t = (a + b) / 2;
  return { t, r: sign * f(t) };
}

/** True when the curve, interpolated at t, is within a small tolerance of (pos, vel): the cache still holds. */
export function stateMatches(c, t, pos, vel) {
  if (!c || t < c.A0 - 1e-6 || t > c.A1) return false;
  const s = numState(c, t);
  const dr = Math.hypot(s.r.x - pos.x, s.r.y - pos.y, s.r.z - pos.z), dv = Math.hypot(s.v.x - vel.x, s.v.y - vel.y, s.v.z - vel.z);
  return dr <= 1e-4 * s.r.length() + 50 && dv <= 1e-4 * s.v.length() + 0.05;
}
