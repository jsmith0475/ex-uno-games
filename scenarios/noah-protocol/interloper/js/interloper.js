// The Interloper: a FICTION rogue planet layered on the real Solar System model (solar/docs/CONTRACT.md).
//
// FICTION. The Interloper's existence, mass and path are invented demo defaults for the game. They are not decided
// by Jerry or by the story's owner, and Ex Uno's public lore gives no mass, path or dates. They may be replaced.
// Everything else (the other 11 bodies, Newtonian gravity, the integrator) is the real model.
//
// What this module does
//   DEFAULT_INTERLOPER  the content of scenarios/noah-protocol/interloper/data/interloper_default.json (that JSON is the source of truth; a unit
//                       test checks that this copy matches it field for field). Embedded so the module loads in a
//                       browser without fetch or JSON import assertions.
//   interloperSystem()  the real 11-body system plus the Interloper as a 12th body, with the Interloper's epoch state
//                       solved so that the FULL 12-body model meets the defining conditions at t_ca:
//                         r_I(t_ca) - r_E(t_ca) = d_ca * u,   v_I(t_ca) - v_E(t_ca) = v_rel * w
//                       (w normalised, u made perpendicular to w and normalised), to |dr| < 1 m and |dv| < 1e-6 m/s.
//
// How it is solved (shooting)
//   Unknown: the Interloper's 6-vector at the epoch. Residual F: the two conditions above after integrating the full
//   12-body system (engine NBody, yoshida6, fixed step SOLVE_H = 300 s, the bake's default step) from the epoch to
//   t_ca. Newton's method with a forward finite-difference Jacobian (6 extra integrations at the coarser step
//   JACOBIAN_H = 1200 s; the Jacobian only steers the iteration, the residual is always evaluated at SOLVE_H, so a
//   coarse Jacobian costs convergence speed, never accuracy). The Jacobian is reused (chord method) while the
//   residual keeps falling fast, and rebuilt when it does not.
//   First guess: the no-Interloper (11-body) model run to t_ca, the Interloper placed on that Earth state per the
//   conditions, and the whole 12-body system integrated back to the epoch.
//   Warm start: for the default parameters a previously solved epoch state is stored below (relative to the Sun).
//   It is never trusted: it is only the starting point of the same Newton iteration, which re-evaluates the residual
//   in the model as it is now and iterates if the residual is not already met.
//   Step convergence: solve stats report the residual of the solved state re-integrated at h/2 (optional, see
//   `checkHalving`); docs/INTERLOPER.md has the measured numbers.
//
// Guard
//   The solved Interloper is run over the whole game span (2089-01-01 .. 2097-09-01). Its minimum distance to every
//   body is reported; the build fails loudly (throws) if it comes within GUARD_RADII (20) x (R_body + R_interloper)
//   of a body, inside a planetary-system barycentre's moon system (the point mass stops being a valid model there),
//   or where the fixed step no longer resolves the encounter: tau / h < GUARD_STEPS (100), with
//   tau = min(d / v_rel, sqrt(d^3 / (GM_body + GM_I))) the encounter time scale. For a sixth-order method the local
//   relative error per encounter goes as (h / tau)^6, so 100 steps per tau keeps it near 1e-12.
//
// Pure module (no DOM, no node:*): imports the read-only engine integrator and the solar constants and system.
import { NBody } from '../../../../engine/js/core/nbody/integrator.js';
import { EPOCH_JD_TDB, END_JD_TDB, DAY, AU } from '../../../../solar/js/constants.js';
import { realSystem } from '../../../../solar/js/system.js';

// ------------------------------------------------------------------------------------------ the default (FICTION)
/** Copy of scenarios/noah-protocol/interloper/data/interloper_default.json (the source of truth; a unit test checks they match). FICTION. */
export const DEFAULT_INTERLOPER = deepFreeze({
  fiction: true,
  status: 'default',
  note: "FICTION. The Interloper's existence, mass and path are invented for the game on top of real mechanics. Ex Uno's public lore gives no mass, path or dates. These are demo defaults proposed by the build, not Jerry's or Jon Hill's decision. They may be replaced.",
  name: 'Interloper',
  frame: 'ecliptic and mean equinox of J2000 (ICRF), Z-up, the frame of the Horizons fixture',
  mass_jupiters: 3,
  gm_jupiter_km3s2: 126686531.9,
  radius_km: 71492,
  t_ca_jd_tdb: 2484568.5,
  t_ca_date: '2090-06-01T00:00:00 TDB',
  d_ca_au: 0.1,
  au_km: 149597870.7,
  miss_dir_u: [0.877312618, 0.479919338, 0.0],
  rel_vel_dir_w: [-0.246190166, 0.450045918, -0.858399134],
  v_rel_kms: 47.0,
  conditions: "At t_ca, in the full n-body model that includes the Interloper, the Interloper's position relative to Earth's centre is d_ca * u and its velocity relative to Earth is v_rel * w. Before use: w = w / |w|; u = u - (u.w) w; u = u / |u|. Because relative velocity is perpendicular to relative position at t_ca, t_ca is exactly a time of closest approach (a stationary point of the distance).",
  design_intent: "Falls from high ecliptic north (inclination ~72 deg) and passes 0.1 AU AHEAD of Earth on 2090-06-01, pulling Earth forward so its orbit grows (semi-major axis about +5%, eccentricity about 0.04) and mean sunlight drops about 9-11% from 2091 on, to fit the lore's Great Freeze of 2092 (Jerry chose 'cool Earth' on 5 Dec 2026; the mass and distance remain demo defaults). Moon-orbit tidal pull about 3% of Earth's at closest approach; low Earth orbit about 2e-7.",
  history: "v1 (5 Dec 2026): 5 Jupiter masses, miss direction opposite (behind Earth): pulled Earth inward and warmed it about 15%, the opposite of the lore's Great Freeze. Replaced by v2.",
  version: 2,
});

/** One-line label for every surface that shows the Interloper. */
export const FICTION_LABEL = 'FICTION: the Interloper (its existence, mass and path) is an invented demo default layered on the real Solar System model; not a decision of the story owner.';

// ------------------------------------------------------------------------------------------ numerical settings
export const SCHEME = 'yoshida6';
/** Integration step of the solve and the guard (s): the bake's default step. */
export const SOLVE_H = 300;
/** Step of the finite-difference Jacobian integrations (s). Steering only; see the header. */
export const JACOBIAN_H = 1200;
/** Contract tolerances on the t_ca conditions. */
export const TOL_POS = 1;        // m
export const TOL_VEL = 1e-6;     // m/s
/** The Newton iteration aims this far below the contract tolerances. */
export const TARGET_FRACTION = 1e-3;
/** Finite-difference perturbations of the epoch state. */
const FD_POS = 1e3;              // m
const FD_VEL = 1e-4;             // m/s
/** At most this many mass halvings in the continuation fallback (see solveInterloper). */
const MAX_CONTINUATION = 6;

// ------------------------------------------------------------------------------------------ guard settings
export const GUARD_RADII = 20;
export const GUARD_STEPS = 100;
/** Mean or equatorial radii, km (IAU WGCCRE / NASA fact sheets). For a system barycentre, the planet's radius. */
export const RADII_KM = Object.freeze({
  sun: 695700, mercury: 2440.5, venus: 6051.8, earth: 6378.137, moon: 1737.4, mars: 3396.2, jupiter: 71492,
  saturn: 60268, uranus: 25559, neptune: 24764, pluto: 1188.3,
});
/**
 * Semi-major axis of the outermost major moon, km, for bodies that are system barycentres in the model: inside
 * this the point-mass barycentre is not a valid model of the system, so the guard treats it as a near miss.
 * Mars: Deimos; Jupiter: Callisto; Saturn: Iapetus; Uranus: Oberon; Neptune: Triton; Pluto: Charon.
 */
export const SYSTEM_RADII_KM = Object.freeze({
  mars: 23463.2, jupiter: 1882700, saturn: 3560820, uranus: 583520, neptune: 354759, pluto: 19591,
});

// Stored warm start for DEFAULT_INTERLOPER: the solved epoch state RELATIVE TO THE SUN, ecliptic, m and m/s.
// Only a starting point for Newton (see the header); regenerate with `node scenarios/noah-protocol/interloper/tools/interloper_report.mjs --warm`.
const DEFAULT_WARM_START = Object.freeze([
  -282453856744.1746, 198585874436.88602, 1006777351811.3234,
  3000.636293581204, -8545.575412361255, -16160.632244675193,
]);

// ------------------------------------------------------------------------------------------ small vector helpers
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = a => Math.hypot(a[0], a[1], a[2]);
const scale3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

/** Ecliptic (Z-up) -> game (Y-up): (x, y, z) -> (x, z, -y), positions and velocities, in place on a copy. */
export function eclipticToGame(state) {
  const out = Float64Array.from(state);
  for (let o = 0; o < out.length; o += 3) {
    const y = out[o + 1], z = out[o + 2];
    out[o + 1] = z; out[o + 2] = -y;
  }
  return out;
}

// ------------------------------------------------------------------------------------------ conditions
/**
 * The defining conditions of `params` in SI: { gm, radius, tCa, dCa, vRel, u, w, rRel: d u, vRelVec: v w }.
 * w = w/|w|; u = u - (u.w) w; u = u/|u| (as the JSON says).
 */
export function interloperConditions(params = DEFAULT_INTERLOPER) {
  const p = params;
  let w = p.rel_vel_dir_w.slice();
  w = scale3(w, 1 / norm3(w));
  let u = p.miss_dir_u.slice();
  u = sub3(u, scale3(w, dot3(u, w)));
  u = scale3(u, 1 / norm3(u));
  const auM = (p.au_km ?? AU / 1e3) * 1e3;
  const dCa = p.d_ca_au * auM;
  const vRel = p.v_rel_kms * 1e3;
  return {
    gm: p.mass_jupiters * p.gm_jupiter_km3s2 * 1e9,
    radius: p.radius_km * 1e3,
    tCa: (p.t_ca_jd_tdb - EPOCH_JD_TDB) * DAY,
    dCa, vRel, u, w,
    rRel: scale3(u, dCa),
    vRelVec: scale3(w, vRel),
  };
}

// ------------------------------------------------------------------------------------------ building the system
/** The 11-body base in the ecliptic frame (realSystem's barycentric shift, which the final shift supersedes). */
function baseSystem() {
  const b = realSystem({ frame: 'ecliptic' });
  const earth = b.ids.indexOf('earth'), sun = b.ids.indexOf('sun');
  if (earth < 0 || sun < 0) throw new Error('interloper: realSystem has no earth or sun');
  return b;
}

/** 12-body { gms, state } from the base and the Interloper's epoch state x (base frame), shifted so the barycentre
 * of all 12 is at rest at the origin (contract: the shift is applied after adding the Interloper). */
function assemble(base, gmI, x) {
  const n = base.gms.length + 1;
  const gms = new Float64Array(n);
  gms.set(base.gms); gms[n - 1] = gmI;
  const st = new Float64Array(6 * n);
  st.set(base.state);
  for (let k = 0; k < 6; k++) st[6 * (n - 1) + k] = x[k];
  return { gms, state: NBody.toBarycentric(gms, st) };
}

/** Integrate from t = 0 to t1 in equal steps no larger than h (engine NBody.advance). */
function run(gms, state, t1, h) {
  const nb = new NBody(gms, state, 0);
  nb.advance(t1, h, SCHEME);
  return nb;
}

/** Residual of the conditions for a 12-body { gms, state } at t = 0 (interloper last, earth at index iE). */
function residualOf(gms, state, cond, iE, h) {
  const nb = run(gms, state, cond.tCa, h);
  const s = nb.state, iI = gms.length - 1;
  const F = new Float64Array(6);
  for (let k = 0; k < 3; k++) {
    F[k] = s[6 * iI + k] - s[6 * iE + k] - cond.rRel[k];
    F[3 + k] = s[6 * iI + 3 + k] - s[6 * iE + 3 + k] - cond.vRelVec[k];
  }
  return F;
}

const posNorm = F => Math.hypot(F[0], F[1], F[2]);
const velNorm = F => Math.hypot(F[3], F[4], F[5]);
const merit = F => posNorm(F) / TOL_POS + velNorm(F) / TOL_VEL;

/** Solve A x = b (6x6, Gaussian elimination with partial pivoting). */
function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (M[p][c] === 0) throw new Error('interloper: singular Jacobian');
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

function sameAsDefault(p) {
  const d = DEFAULT_INTERLOPER;
  const keys = ['mass_jupiters', 'gm_jupiter_km3s2', 't_ca_jd_tdb', 'd_ca_au', 'au_km', 'v_rel_kms'];
  if (!keys.every(k => p[k] === d[k])) return false;
  return [0, 1, 2].every(k => p.miss_dir_u[k] === d.miss_dir_u[k] && p.rel_vel_dir_w[k] === d.rel_vel_dir_w[k]);
}

/**
 * First guess: no-Interloper model to t_ca, Interloper put on that Earth state per the conditions, the 12-body
 * system integrated back to the epoch. Returned relative to the base frame (via the Sun).
 */
export function initialGuess(base, cond, h = SOLVE_H) {
  const iE = base.ids.indexOf('earth'), iS = base.ids.indexOf('sun');
  const nb11 = run(base.gms, base.state, cond.tCa, h);
  const n = base.gms.length + 1;
  const gms = new Float64Array(n); gms.set(base.gms); gms[n - 1] = cond.gm;
  const st = new Float64Array(6 * n); st.set(nb11.state);
  for (let k = 0; k < 3; k++) {
    st[6 * (n - 1) + k] = nb11.state[6 * iE + k] + cond.rRel[k];
    st[6 * (n - 1) + 3 + k] = nb11.state[6 * iE + 3 + k] + cond.vRelVec[k];
  }
  const back = new NBody(gms, st, cond.tCa);
  back.advance(0, h, SCHEME);
  const x = new Array(6);
  for (let k = 0; k < 6; k++) x[k] = back.state[6 * (n - 1) + k] - back.state[6 * iS + k] + base.state[6 * iS + k];
  return x;
}

/**
 * Shooting solve of the Interloper's epoch state (base frame, ecliptic). Returns { x, F, stats }.
 * opts: { h = SOLVE_H, hJac = JACOBIAN_H, warmStart (6-vector relative to the Sun, or true for the stored default,
 * or false), maxIter = 25, checkHalving = false, continuation = true }
 * Damped Newton (backtracking on the merit |dr|/1 m + |dv|/1e-6 m/s). If it fails, mass continuation: solve the
 * same path with half the mass (recursively) and start from that. stats.iterations and stats.evaluations then
 * include the continuation steps; stats.continuation counts the halvings.
 */
export function solveInterloper(base, params = DEFAULT_INTERLOPER, opts = {}) {
  const depth = opts._depth ?? 0;
  try {
    return solveCore(base, params, opts);
  } catch (e) {
    // Mass continuation for strongly nonlinear passes (massive and close): solve with half the mass, then use that
    // epoch state as the start for the full mass. Recursive, at most MAX_CONTINUATION halvings.
    if (opts.continuation === false || depth >= MAX_CONTINUATION || !/did not meet/.test(e.message)) throw e;
    const half = { ...params, mass_jupiters: params.mass_jupiters / 2 };
    const s = solveInterloper(base, half, { ...opts, checkHalving: false, _depth: depth + 1 });
    const r = solveCore(base, params, { ...opts, warmStart: s.xSun });
    r.stats.continuation = (s.stats.continuation ?? 0) + 1;
    r.stats.evaluations += s.stats.evaluations;
    r.stats.iterations += s.stats.iterations;
    return r;
  }
}

function solveCore(base, params, opts) {
  const { h = SOLVE_H, hJac = JACOBIAN_H, maxIter = 25, checkHalving = false } = opts;
  let { warmStart = true } = opts;
  const t0 = Date.now();
  const cond = interloperConditions(params);
  if (!(cond.tCa > 0)) throw new Error('interloper: t_ca must be after the epoch');
  const iE = base.ids.indexOf('earth'), iS = base.ids.indexOf('sun');
  let evaluations = 0, jacobians = 0;
  const F_of = (x, hh = h) => { evaluations++; const a = assemble(base, cond.gm, x); return residualOf(a.gms, a.state, cond, iE, hh); };

  let x, start;
  if (warmStart === true) warmStart = sameAsDefault(params) ? DEFAULT_WARM_START : null;
  if (warmStart && warmStart.length === 6) {
    x = warmStart.map((v, k) => v + base.state[6 * iS + k]);
    start = 'warm';
  } else {
    x = initialGuess(base, cond, h);
    start = 'guess';
  }

  const tgtPos = TOL_POS * TARGET_FRACTION, tgtVel = TOL_VEL * TARGET_FRACTION;
  const history = [];
  let J = null, F = F_of(x), it = 0, best = { x: x.slice(), F };
  history.push({ iter: 0, pos: posNorm(F), vel: velNorm(F) });
  const jacobian = () => {
    jacobians++;
    const Fj = F_of(x, hJac);
    const cols = [];
    for (let j = 0; j < 6; j++) {
      const d = j < 3 ? FD_POS : FD_VEL;
      const xp = x.slice(); xp[j] += d;
      const Fp = F_of(xp, hJac);
      cols.push(Array.from(Fp, (v, i) => (v - Fj[i]) / d));
    }
    return Array.from({ length: 6 }, (_, i) => cols.map(c => c[i]));
  };
  while (!(posNorm(F) < tgtPos && velNorm(F) < tgtVel) && it < maxIter) {
    // damped Newton: full step first; if the merit does not fall, rebuild the Jacobian here (once), then halve
    let fresh = false;
    if (!J) { J = jacobian(); fresh = true; }
    let dx = solveLinear(J, Array.from(F, v => -v));
    let lambda = 1, xn = null, Fn = null, accepted = false;
    for (let ls = 0; ls < 12; ls++) {
      xn = x.map((v, k) => v + lambda * dx[k]);
      Fn = F_of(xn);
      if (merit(Fn) < merit(F)) { accepted = true; break; }
      if (!fresh) { J = jacobian(); fresh = true; dx = solveLinear(J, Array.from(F, v => -v)); continue; }
      lambda /= 2;
    }
    it++;
    history.push({ iter: it, pos: posNorm(Fn), vel: velNorm(Fn), lambda, accepted });
    if (!accepted) break;                       // no descent left: at the round-off floor (or truly stuck)
    if (merit(Fn) / merit(F) > 0.3) J = null;   // slow: rebuild the Jacobian at the new point
    x = xn; F = Fn;
    if (merit(F) < merit(best.F)) best = { x: x.slice(), F };
  }
  x = best.x; F = best.F;
  const residualPos = posNorm(F), residualVel = velNorm(F);
  if (!(residualPos < TOL_POS && residualVel < TOL_VEL)) {
    throw new Error(`interloper: shooting did not meet the contract tolerances: |dr| = ${residualPos} m, |dv| = ${residualVel} m/s after ${it} iterations`);
  }
  const stats = {
    iterations: it, residualPos, residualVel, start, h, hJacobian: hJac, scheme: SCHEME,
    evaluations, jacobians, history, wallMs: Date.now() - t0,
  };
  if (checkHalving) {
    // the same solved state re-integrated at h/2 and h/4: how much the residual moves with the step
    const F2 = F_of(x, h / 2), F4 = F_of(x, h / 4);
    const d12 = F.map((v, k) => F2[k] - v), d24 = F2.map((v, k) => F4[k] - v);
    stats.halving = {
      steps: [h, h / 2, h / 4],
      residualPos: [residualPos, posNorm(F2), posNorm(F4)],
      residualVel: [residualVel, velNorm(F2), velNorm(F4)],
      changePos: [posNorm(d12), posNorm(d24)],      // |F(h/2) - F(h)|, |F(h/4) - F(h/2)|, m
      changeVel: [velNorm(d12), velNorm(d24)],      // m/s
    };
  }
  const xSun = x.map((v, k) => v - base.state[6 * iS + k]);
  return { x, xSun, F, cond, stats };
}

// ------------------------------------------------------------------------------------------ guard
/**
 * Run a 12-body system (interloper last, ecliptic or game frame, t = 0) to t1 and report the Interloper's
 * minimum distance to every body. Throws if a limit is broken (unless throwOnFail = false); the report is on
 * the error as `err.guard`.
 * opts: { t1 = end of the span, h = SOLVE_H, tBreak (also land exactly on this time, e.g. t_ca), onStep(nb) }
 */
export function interloperGuard(sys, opts = {}) {
  const { t1 = (END_JD_TDB - EPOCH_JD_TDB) * DAY, h = SOLVE_H, tBreak, throwOnFail = true, onStep } = opts;
  const n = sys.gms.length, iI = n - 1;
  const rI = (sys.radius ?? DEFAULT_INTERLOPER.radius_km * 1e3);
  const nb = new NBody(sys.gms, sys.state, sys.t ?? 0);
  const rows = sys.ids.slice(0, iI).map((id, i) => ({
    id, index: i, minDist: Infinity, tMin: NaN, vAtMin: NaN, minTauOverH: Infinity, tMinTau: NaN,
    limit: Math.max(GUARD_RADII * ((RADII_KM[id] ?? 0) * 1e3 + rI), (SYSTEM_RADII_KM[id] ?? 0) * 1e3),
  }));
  const check = () => {
    const s = nb.state, o = 6 * iI;
    for (const r of rows) {
      const oi = 6 * r.index;
      const dx = s[o] - s[oi], dy = s[o + 1] - s[oi + 1], dz = s[o + 2] - s[oi + 2];
      const dvx = s[o + 3] - s[oi + 3], dvy = s[o + 4] - s[oi + 4], dvz = s[o + 5] - s[oi + 5];
      const d = Math.hypot(dx, dy, dz), v = Math.hypot(dvx, dvy, dvz);
      if (d < r.minDist) { r.minDist = d; r.tMin = nb.t; r.vAtMin = v; }
      const tau = Math.min(d / v, Math.sqrt(d * d * d / (nb.gms[r.index] + nb.gms[iI])));
      const q = tau / h;
      if (q < r.minTauOverH) { r.minTauOverH = q; r.tMinTau = nb.t; }
    }
    if (onStep) onStep(nb);
  };
  let breakState = null;
  check();
  const legs = (tBreak !== undefined && tBreak > nb.t && tBreak < t1) ? [tBreak, t1] : [t1];
  for (const tl of legs) {
    const span = tl - nb.t;
    const steps = Math.max(1, Math.ceil(Math.abs(span) / h));
    const hs = span / steps;
    for (let k = 0; k < steps; k++) { nb.step(hs, SCHEME); check(); }
    nb.t = tl;
    if (tl === tBreak) breakState = Float64Array.from(nb.state);
  }
  const failures = [];
  for (const r of rows) {
    if (r.minDist < r.limit) failures.push(`${r.id}: minimum distance ${(r.minDist / 1e3).toFixed(0)} km < limit ${(r.limit / 1e3).toFixed(0)} km`);
    if (r.minTauOverH < GUARD_STEPS) failures.push(`${r.id}: encounter time scale only ${r.minTauOverH.toFixed(1)} steps of h = ${h} s (< ${GUARD_STEPS})`);
  }
  const report = { t1, h, ok: failures.length === 0, failures, bodies: rows, tBreak, breakState };
  if (failures.length && throwOnFail) {
    const err = new Error(`INTERLOPER GUARD FAILED (FICTION scenario): ${failures.join('; ')}`);
    err.guard = report;
    throw err;
  }
  return report;
}

// ------------------------------------------------------------------------------------------ public entry point
/**
 * The real system plus the FICTION Interloper (12 bodies, interloper last), engine n-body shape:
 * { ids, parents, gms, state, t: 0, frame, fiction: true, label, interloper: params, solve, guard }.
 * solve = { iterations, residualPos, residualVel, ... } (residuals measured on the returned system's own run).
 * opts: { frame = 'game', h = SOLVE_H, hJac = JACOBIAN_H, guard = true, warmStart = true, checkHalving = false }
 */
export function interloperSystem(params = DEFAULT_INTERLOPER, opts = {}) {
  const { frame = 'game', guard = true } = opts;
  if (frame !== 'game' && frame !== 'ecliptic') throw new Error(`interloperSystem: unknown frame '${frame}'`);
  const base = baseSystem();
  const sol = solveInterloper(base, params, opts);
  const { gms, state } = assemble(base, sol.cond.gm, sol.x);
  const sys = {
    ids: [...base.ids, 'interloper'],
    parents: Int32Array.from([...base.parents, base.ids.indexOf('sun')]),
    gms, state, t: 0, frame: 'ecliptic',
    fiction: true, label: FICTION_LABEL, interloper: params, radius: sol.cond.radius,
    solve: { ...sol.stats, epochStateHelio: sol.xSun },
  };
  if (guard) {
    sys.guard = interloperGuard(sys, { h: opts.h ?? SOLVE_H, tBreak: sol.cond.tCa });
    // the conditions re-measured on the guard's own run of the returned system (lands exactly on t_ca)
    const s = sys.guard.breakState, iE = sys.ids.indexOf('earth'), iI = sys.ids.length - 1;
    const c = sol.cond;
    const dr = [0, 1, 2].map(k => s[6 * iI + k] - s[6 * iE + k] - c.rRel[k]);
    const dv = [0, 1, 2].map(k => s[6 * iI + 3 + k] - s[6 * iE + 3 + k] - c.vRelVec[k]);
    sys.solve.guardRunResidualPos = norm3(dr);
    sys.solve.guardRunResidualVel = norm3(dv);
  }
  if (frame === 'game') { sys.state = eclipticToGame(sys.state); sys.frame = 'game'; }
  return sys;
}
