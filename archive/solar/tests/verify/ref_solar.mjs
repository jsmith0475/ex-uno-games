// Independent reference for the solar/ n-body model (see solar/docs/CONTRACT.md).
//
// Imports NOTHING from the game (solar/js, engine/js). Own constants, own fixture parsing, own barycentre shift,
// own ecliptic -> game frame mapping, own integrator, own Interloper shooting solve, own closest-approach finder.
//
// Integrator: Dormand-Prince 8(5,3) "DOP853", an explicit adaptive Runge-Kutta method of order 8 with an embedded
// 5th/3rd-order error estimator and a 7th-order continuous (dense) output, from
//   E. Hairer, S. P. Norsett, G. Wanner, "Solving Ordinary Differential Equations I: Nonstiff Problems",
//   2nd ed., Springer 1993, Sec. II.5 and II.6 (Fortran code dop853.f, Hairer & Wanner).
// The coefficient tables below were transcribed mechanically (by a script, to full double precision) from
// SciPy 1.18.1 scipy/integrate/_ivp/dop853_coefficients.py, which reproduces dop853.f; the step / error-norm /
// dense-output structure follows the same sources (SciPy rk.py DOP853). It is a different family from the game's
// fixed-step symplectic integrator; it is verified here on a Kepler orbit against the analytic solution.
//
// The error norm differs from dop853.f in one deliberate way: the Euclidean norm of the scaled error is used
// WITHOUT dividing by sqrt(n) (stricter, so no single body's error is diluted by the other 65 components).
import { readFileSync } from 'node:fs';

// ------------------------------------------------------------------------------------------ constants
export const EPOCH_JD = 2484052.5;          // 2089-01-01 00:00 TDB
export const END_JD = 2487217.5;            // 2097-09-01 00:00 TDB
export const DAY = 86400;
export const AU = 149597870700;             // m (IAU 2012)
export const C_LIGHT = 299792458;           // m/s (used only for the GR-size estimate of group B bounds)
export const jdToT = jd => (jd - EPOCH_JD) * DAY;
export const tToJd = t => EPOCH_JD + t / DAY;

/** Body order of the model (contract BODY_IDS) and the fixture key of each. */
export const IDS = ['sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
export const FIXTURE_KEY = { sun: 'sun', mercury: 'mercury', venus: 'venus', earth: 'earth', moon: 'moon', mars: 'mars_bary',
  jupiter: 'jupiter_bary', saturn: 'saturn_bary', uranus: 'uranus_bary', neptune: 'neptune_bary', pluto: 'pluto_bary' };
/** GM in km^3/s^2, DE440 (copied from the contract). */
export const GM_KM3 = { sun: 132712440041.279419, mercury: 22031.868551, venus: 324858.592, earth: 398600.435507,
  moon: 4902.800118, mars: 42828.375816, jupiter: 126712764.1, saturn: 37940584.8418, uranus: 5794556.4,
  neptune: 6836527.10058, pluto: 975.5 };
export const GM = Object.fromEntries(Object.entries(GM_KM3).map(([k, v]) => [k, v * 1e9]));

// ------------------------------------------------------------------------------------------ data
const here = new URL('.', import.meta.url);
let _hz = null, _il = null;
/** The Horizons fixture: { dates, jd, rows: { id: [[JD, x..vz] in m, m/s] } }. */
export function horizons() {
  if (_hz) return _hz;
  const raw = JSON.parse(readFileSync(new URL('../../fixtures/hz_raw.json', here), 'utf8'));
  const rows = {};
  for (const id of IDS) {
    const b = raw.bodies[FIXTURE_KEY[id]];
    if (!b) throw new Error('fixture lacks ' + FIXTURE_KEY[id]);
    rows[id] = b.rows.map(r => [r[0], r[1] * 1e3, r[2] * 1e3, r[3] * 1e3, r[4] * 1e3, r[5] * 1e3, r[6] * 1e3]);
    rows[id].forEach((r, k) => { if (r[0] !== raw.jd[k]) throw new Error('fixture JD mismatch ' + id); });
  }
  if (raw.jd[0] !== EPOCH_JD) throw new Error('fixture row 0 is not the epoch');
  return (_hz = { dates: raw.dates, jd: raw.jd, rows });
}
export function interloperParams() {
  if (!_il) _il = JSON.parse(readFileSync(new URL('../../../scenarios/noah-protocol/interloper/data/interloper_default.json', here), 'utf8'));
  return _il;
}

// ------------------------------------------------------------------------------------------ vectors
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => Math.hypot(a[0], a[1], a[2]);
export const pos = (y, i) => [y[6 * i], y[6 * i + 1], y[6 * i + 2]];
export const vel = (y, i) => [y[6 * i + 3], y[6 * i + 4], y[6 * i + 5]];

// ------------------------------------------------------------------------------------------ frames, shift
/** Ecliptic (Z-up) -> game (Y-up): (x, y, z) -> (x, z, -y), for a whole 6N state. */
export function eclToGame(s) {
  const o = new Float64Array(s.length);
  for (let k = 0; k < s.length; k += 3) { o[k] = s[k]; o[k + 1] = s[k + 2]; o[k + 2] = -s[k + 1]; }
  return o;
}
export function gameToEcl(s) {
  const o = new Float64Array(s.length);
  for (let k = 0; k < s.length; k += 3) { o[k] = s[k]; o[k + 1] = -s[k + 2]; o[k + 2] = s[k + 1]; }
  return o;
}
/** Subtract the GM-weighted mean position and velocity (barycentre at rest at the origin). */
export function baryShift(state, gms) {
  const N = gms.length, c = [0, 0, 0, 0, 0, 0];
  let m = 0;
  for (let i = 0; i < N; i++) { m += gms[i]; for (let k = 0; k < 6; k++) c[k] += gms[i] * state[6 * i + k]; }
  const o = new Float64Array(state.length);
  for (let i = 0; i < N; i++) for (let k = 0; k < 6; k++) o[6 * i + k] = state[6 * i + k] - c[k] / m;
  return o;
}
/** Horizons state of body `id` at fixture row k (m, m/s, SSB, ecliptic). */
export const hzState = (id, k) => horizons().rows[id][k].slice(1);

/** Unshifted Horizons epoch state of the 11 real bodies (SSB, ecliptic). */
export function rawEpochState() {
  const s = new Float64Array(6 * IDS.length);
  IDS.forEach((id, i) => s.set(hzState(id, 0), 6 * i));
  return s;
}

/** The reference real system: { ids, gms, state (6N, per body x y z vx vy vz), frame }. */
export function realSystemRef({ frame = 'game' } = {}) {
  const gms = Float64Array.from(IDS.map(id => GM[id]));
  let state = baryShift(rawEpochState(), gms);
  if (frame === 'game') state = eclToGame(state);
  return { ids: IDS.slice(), gms, state, frame };
}

// ------------------------------------------------------------------------------------------ dynamics
/** dy/dt for point-mass Newtonian n-body, state per body [x y z vx vy vz]. Writes into out. */
export function nbodyRhs(gms) {
  const N = gms.length;
  return (t, y, out) => {
    for (let i = 0; i < N; i++) {
      out[6 * i] = y[6 * i + 3]; out[6 * i + 1] = y[6 * i + 4]; out[6 * i + 2] = y[6 * i + 5];
      out[6 * i + 3] = 0; out[6 * i + 4] = 0; out[6 * i + 5] = 0;
    }
    for (let i = 0; i < N; i++) {
      const xi = y[6 * i], yi = y[6 * i + 1], zi = y[6 * i + 2];
      for (let j = i + 1; j < N; j++) {
        const dx = y[6 * j] - xi, dy = y[6 * j + 1] - yi, dz = y[6 * j + 2] - zi;
        const r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2), ir3 = 1 / (r2 * r);
        const fi = gms[j] * ir3, fj = gms[i] * ir3;
        out[6 * i + 3] += fi * dx; out[6 * i + 4] += fi * dy; out[6 * i + 5] += fi * dz;
        out[6 * j + 3] -= fj * dx; out[6 * j + 4] -= fj * dy; out[6 * j + 5] -= fj * dz;
      }
    }
  };
}

// ------------------------------------------------------------------------------------------ DOP853
// Coefficients: Hairer & Wanner dop853.f via SciPy 1.18.1 dop853_coefficients.py (see header). A is sparse:
// A[s] = { j: a_sj }. Rows 0..11 are the 12 stages, row 12 = B (the 8th-order weights), rows 13..15 the 3 extra
// stages for dense output. E3, E5: error-estimator weights over K[0..12] (K[12] = f at the new point).
// D: the 4 higher dense-output coefficient rows over K[0..15].
const C = [0.0, 0.05260015195876773, 0.0789002279381516, 0.1183503419072274, 0.2816496580927726, 0.3333333333333333, 0.25, 0.3076923076923077, 0.6512820512820513, 0.6, 0.8571428571428571, 1.0, 1.0, 0.1, 0.2, 0.7777777777777778];
const A = [
  {},
  {0: 0.05260015195876773},
  {0: 0.0197250569845379, 1: 0.0591751709536137},
  {0: 0.02958758547680685, 2: 0.08876275643042054},
  {0: 0.2413651341592667, 2: -0.8845494793282861, 3: 0.924834003261792},
  {0: 0.037037037037037035, 3: 0.17082860872947386, 4: 0.12546768756682242},
  {0: 0.037109375, 3: 0.17025221101954405, 4: 0.06021653898045596, 5: -0.017578125},
  {0: 0.03709200011850479, 3: 0.17038392571223998, 4: 0.10726203044637328, 5: -0.015319437748624402, 6: 0.008273789163814023},
  {0: 0.6241109587160757, 3: -3.3608926294469414, 4: -0.868219346841726, 5: 27.59209969944671, 6: 20.154067550477894, 7: -43.48988418106996},
  {0: 0.47766253643826434, 3: -2.4881146199716677, 4: -0.590290826836843, 5: 21.230051448181193, 6: 15.279233632882423, 7: -33.28821096898486, 8: -0.020331201708508627},
  {0: -0.9371424300859873, 3: 5.186372428844064, 4: 1.0914373489967295, 5: -8.149787010746927, 6: -18.52006565999696, 7: 22.739487099350505, 8: 2.4936055526796523, 9: -3.0467644718982196},
  {0: 2.273310147516538, 3: -10.53449546673725, 4: -2.0008720582248625, 5: -17.9589318631188, 6: 27.94888452941996, 7: -2.8589982771350235, 8: -8.87285693353063, 9: 12.360567175794303, 10: 0.6433927460157636},
  {0: 0.054293734116568765, 5: 4.450312892752409, 6: 1.8915178993145003, 7: -5.801203960010585, 8: 0.3111643669578199, 9: -0.1521609496625161, 10: 0.20136540080403034, 11: 0.04471061572777259},
  {0: 0.056167502283047954, 6: 0.25350021021662483, 7: -0.2462390374708025, 8: -0.12419142326381637, 9: 0.15329179827876568, 10: 0.00820105229563469, 11: 0.007567897660545699, 12: -0.008298},
  {0: 0.03183464816350214, 5: 0.028300909672366776, 6: 0.053541988307438566, 7: -0.05492374857139099, 10: -0.00010834732869724932, 11: 0.0003825710908356584, 12: -0.00034046500868740456, 13: 0.1413124436746325},
  {0: -0.42889630158379194, 5: -4.697621415361164, 6: 7.683421196062599, 7: 4.06898981839711, 8: 0.3567271874552811, 12: -0.0013990241651590145, 13: 2.9475147891527724, 14: -9.15095847217987}];
const E3 = [-0.18980075407240762, 0.0, 0.0, 0.0, 0.0, 4.450312892752409, 1.8915178993145003, -5.801203960010585, -0.4226823213237919, -0.1521609496625161, 0.20136540080403034, 0.02265179219836082, 0.0];
const E5 = [0.01312004499419488, 0.0, 0.0, 0.0, 0.0, -1.2251564463762044, -0.4957589496572502, 1.6643771824549864, -0.35032884874997366, 0.3341791187130175, 0.08192320648511571, -0.022355307863886294, 0.0];
const D = [
  {0: -8.428938276109013, 5: 0.5667149535193777, 6: -3.0689499459498917, 7: 2.38466765651207, 8: 2.117034582445028, 9: -0.871391583777973, 10: 2.2404374302607883, 11: 0.6315787787694688, 12: -0.08899033645133331, 13: 18.148505520854727, 14: -9.194632392478356, 15: -4.436036387594894},
  {0: 10.427508642579134, 5: 242.28349177525817, 6: 165.20045171727028, 7: -374.5467547226902, 8: -22.113666853125306, 9: 7.733432668472264, 10: -30.674084731089398, 11: -9.332130526430229, 12: 15.697238121770845, 13: -31.139403219565178, 14: -9.35292435884448, 15: 35.81684148639408},
  {0: 19.985053242002433, 5: -387.0373087493518, 6: -189.17813819516758, 7: 527.8081592054236, 8: -11.57390253995963, 9: 6.8812326946963, 10: -1.0006050966910838, 11: 0.7777137798053443, 12: -2.778205752353508, 13: -60.19669523126412, 14: 84.32040550667716, 15: 11.99229113618279},
  {0: -25.69393346270375, 5: -154.18974869023643, 6: -231.5293791760455, 7: 357.6391179106141, 8: 93.40532418362432, 9: -37.45832313645163, 10: 104.0996495089623, 11: 29.8402934266605, 12: -43.53345659001114, 13: 96.32455395918828, 14: -39.17726167561544, 15: -149.72683625798564}];
const NS = 12, SAFETY = 0.9, MIN_FACTOR = 0.2, MAX_FACTOR = 10, ERR_EXP = -1 / 8;
const Asp = A.map(r => Object.entries(r).map(([j, a]) => [Number(j), a]));
const Dsp = D.map(r => Object.entries(r).map(([j, a]) => [Number(j), a]));

/**
 * Integrate y' = f(t, y) from t0 to t1 (either direction) with DOP853.
 *   opts.atol: number or Float64Array (per component), opts.rtol (default 0), opts.h0 (first step try),
 *   opts.stops: times (between t0 and t1) at which the integrator lands exactly and records y,
 *   opts.dense: keep the 7th-order continuous output of every step (DenseSolution in result.dense),
 *   opts.maxSteps.
 * Returns { t, y, steps, rejected, nfev, stops: [{ t, y }], dense }.
 */
export function dop853(f, t0, y0, t1, opts = {}) {
  const n = y0.length, dir = t1 >= t0 ? 1 : -1;
  const atol = typeof opts.atol === 'number' || opts.atol === undefined ? new Float64Array(n).fill(opts.atol ?? 1e-6) : opts.atol;
  const rtol = opts.rtol ?? 0, maxSteps = opts.maxSteps ?? 5e6;
  const stops = (opts.stops || []).filter(s => dir * (s - t0) > 0 && dir * (t1 - s) >= 0).sort((a, b) => dir * (a - b));
  const K = Array.from({ length: 16 }, () => new Float64Array(n));
  const yt = new Float64Array(n), ynew = new Float64Array(n), comp = new Float64Array(n), dyv = new Float64Array(n);
  let y = Float64Array.from(y0), t = t0;
  f(t, y, K[0]);
  let nfev = 1, steps = 0, rejected = 0, habs = Math.abs(opts.h0 ?? Math.min(3600, Math.abs(t1 - t0) || 1));
  const stopOut = [], dense = opts.dense ? new DenseSolution(n, dir) : null;
  let si = 0;
  const stage = (s, h) => {
    const row = Asp[s];
    for (let i = 0; i < n; i++) { let acc = 0; for (const [j, a] of row) acc += a * K[j][i]; yt[i] = y[i] + h * acc; }
  };
  while (dir * (t1 - t) > 0) {
    if (steps >= maxSteps) throw new Error('dop853: too many steps');
    const target = si < stops.length ? stops[si] : t1;
    let accepted = false, wasRejected = false, h = 0, tn = 0;
    while (!accepted) {
      if (habs < 1e-9 * Math.max(1, Math.abs(t))) throw new Error('dop853: step size underflow at t=' + t);
      h = dir * habs; tn = t + h;
      const clipped = dir * (tn - target) >= 0;
      if (clipped) { tn = target; h = tn - t; }
      for (let s = 1; s < NS; s++) { stage(s, h); f(t + C[s] * h, yt, K[s]); }
      // 8th-order solution (row 12 of A = B), compensated summation of the increment
      const B = Asp[12];
      for (let i = 0; i < n; i++) {
        let acc = 0; for (const [j, a] of B) acc += a * K[j][i];
        const d = h * acc - comp[i]; dyv[i] = d; ynew[i] = y[i] + d;
      }
      f(tn, ynew, K[12]); nfev += NS;
      let e5 = 0, e3 = 0;
      for (let i = 0; i < n; i++) {
        let s5 = 0, s3 = 0;
        for (let j = 0; j < 13; j++) { s5 += E5[j] * K[j][i]; s3 += E3[j] * K[j][i]; }
        const sc = atol[i] + rtol * Math.max(Math.abs(y[i]), Math.abs(ynew[i]));
        s5 /= sc; s3 /= sc; e5 += s5 * s5; e3 += s3 * s3;
      }
      const err = e5 === 0 && e3 === 0 ? 0 : Math.abs(h) * e5 / Math.sqrt(e5 + 0.01 * e3);
      if (err < 1) {
        let fac = err === 0 ? MAX_FACTOR : Math.min(MAX_FACTOR, SAFETY * err ** ERR_EXP);
        if (wasRejected) fac = Math.min(1, fac);
        // a step shortened to land on a stop leaves the planned step size as it was
        if (!clipped) habs = Math.abs(h) * fac;
        accepted = true;
      } else {
        habs = Math.abs(h) * Math.max(MIN_FACTOR, SAFETY * err ** ERR_EXP);
        wasRejected = true; rejected++;
      }
    }
    if (dense) {
      for (let s = 13; s < 16; s++) { stage(s, h); f(t + C[s] * h, yt, K[s]); }
      nfev += 3;
      dense.push(t, h, y, ynew, K, Dsp);
    }
    for (let i = 0; i < n; i++) comp[i] = (ynew[i] - y[i]) - dyv[i];
    y.set(ynew); t = tn; K[0].set(K[12]); steps++;
    if (si < stops.length && t === stops[si]) { stopOut.push({ t, y: Float64Array.from(y) }); si++; }
  }
  return { t, y, steps, rejected, nfev, stops: stopOut, dense };
}

/** The continuous output: one segment per step, y(t_old + x h) = y_old + sum of the F rows (Horner in x, 1-x). */
export class DenseSolution {
  constructor(n, dir) { this.n = n; this.dir = dir; this.t0 = []; this.h = []; this.seg = []; }
  push(t, h, yOld, yNew, K, Dsp) {
    const n = this.n, s = new Float64Array(8 * n);
    s.set(yOld, 0);
    for (let i = 0; i < n; i++) {
      const dy = yNew[i] - yOld[i];
      s[n + i] = dy;
      s[2 * n + i] = h * K[0][i] - dy;
      s[3 * n + i] = 2 * dy - h * (K[12][i] + K[0][i]);
    }
    for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) {
      let acc = 0; for (const [j, a] of Dsp[k]) acc += a * K[j][i];
      s[(4 + k) * n + i] = h * acc;
    }
    this.t0.push(t); this.h.push(h); this.seg.push(s);
  }
  get tStart() { return this.t0[0]; }
  get tEnd() { const k = this.t0.length - 1; return this.t0[k] + this.h[k]; }
  segIndex(t) {
    let lo = 0, hi = this.t0.length - 1;
    const d = this.dir;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (d * (t - this.t0[mid]) >= 0) lo = mid; else hi = mid - 1; }
    return lo;
  }
  /** Full state at t, or only components [i0, i0+len) when given. */
  at(t, i0 = 0, len = this.n, k = this.segIndex(t)) {
    const n = this.n, s = this.seg[k], x = (t - this.t0[k]) / this.h[k], o = new Float64Array(len);
    for (let c = 0; c < len; c++) {
      const i = i0 + c;
      let v = 0;
      for (let r = 7; r >= 1; r--) { v += s[r * n + i]; v *= ((7 - r) % 2 === 0) ? x : 1 - x; }
      o[c] = s[i] + v;
    }
    return o;
  }
  /** Position and velocity of body b at t. */
  body(t, b) { const o = this.at(t, 6 * b, 6); return { r: [o[0], o[1], o[2]], v: [o[3], o[4], o[5]] }; }
}

// ------------------------------------------------------------------------------------------ propagation
/** Reference tolerance: absolute, position atol (m) and velocity atol (m/s) = TOL_POS * VEL_PER_POS. */
export const TOL_POS = 1e-5, VEL_PER_POS = 1e-6;
export function atolFor(N, tolPos = TOL_POS) {
  const a = new Float64Array(6 * N);
  for (let i = 0; i < N; i++) for (let k = 0; k < 6; k++) a[6 * i + k] = k < 3 ? tolPos : tolPos * VEL_PER_POS;
  return a;
}
/** Propagate a system { gms, state } from t0 to t1. opts: tolPos, stops, dense, t0. */
export function propagate(sys, t1, opts = {}) {
  const N = sys.gms.length;
  return dop853(nbodyRhs(sys.gms), opts.t0 ?? 0, sys.state, t1, { atol: atolFor(N, opts.tolPos ?? TOL_POS), stops: opts.stops, dense: opts.dense, h0: opts.h0 ?? 600 });
}

// ------------------------------------------------------------------------------------------ Kepler (self-test)
/** Analytic two-body (elliptic) state at time t, from periapsis at t=0, in the orbit plane (x to periapsis). */
export function keplerState(mu, a, e, t) {
  const n = Math.sqrt(mu / (a * a * a)), M = n * t;
  let E = e < 0.8 ? M : Math.PI;
  for (let k = 0; k < 60; k++) { const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= dE; if (Math.abs(dE) < 1e-16) break; }
  const cE = Math.cos(E), sE = Math.sin(E), b = a * Math.sqrt(1 - e * e), Ed = n / (1 - e * cE);
  return { r: [a * (cE - e), b * sE, 0], v: [-a * sE * Ed, b * cE * Ed, 0] };
}

// ------------------------------------------------------------------------------------------ elements
/** Osculating eccentricity of relative state (r, v) about mu. */
export function eccentricity(r, v, mu) {
  const h = cross(r, v), rr = norm(r);
  const ev = sub(scl(cross(v, h), 1 / mu), scl(r, 1 / rr));
  return norm(ev);
}

// ------------------------------------------------------------------------------------------ Interloper
/** u, w normalised as the JSON says: w = w/|w|; u = u - (u.w) w; u = u/|u|. */
export function interloperDirections(p = interloperParams()) {
  const w = scl(p.rel_vel_dir_w, 1 / norm(p.rel_vel_dir_w));
  let u = sub(p.miss_dir_u, scl(w, dot(p.miss_dir_u, w)));
  u = scl(u, 1 / norm(u));
  return { u, w };
}

/** Residual (6) at t_ca of the full 12-body model for an Interloper epoch state X (raw SSB ecliptic frame). */
function residualAt(raw11, gms12, X, tca, target, tolPos) {
  const s = new Float64Array(72); s.set(raw11); s.set(X, 66);
  const r = dop853(nbodyRhs(gms12), 0, s, tca, { atol: atolFor(12, tolPos), h0: 600 });
  const e = 3, I = 11, y = r.y, out = new Float64Array(6);
  for (let k = 0; k < 6; k++) out[k] = (y[6 * I + k] - y[6 * e + k]) - target[k];
  return { res: out, y };
}

/** 6x6 solve (Gaussian elimination, partial pivoting). */
export function solve6(M, b) {
  const n = b.length, a = M.map(r => Array.from(r)), x = Array.from(b);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]]; [x[c], x[p]] = [x[p], x[c]];
    for (let r = c + 1; r < n; r++) { const f = a[r][c] / a[c][c]; for (let k = c; k < n; k++) a[r][k] -= f * a[c][k]; x[r] -= f * x[c]; }
  }
  for (let c = n - 1; c >= 0; c--) { let s = x[c]; for (let k = c + 1; k < n; k++) s -= a[c][k] * x[k]; x[c] = s / a[c][c]; }
  return x;
}
export function invert6(M) {
  const cols = [];
  for (let k = 0; k < 6; k++) { const e = new Array(6).fill(0); e[k] = 1; cols.push(solve6(M, e)); }
  return M.map((_, i) => cols.map(c => c[i]));
}

/**
 * Build the 12-body Interloper system by shooting (own Newton iteration, finite-difference Jacobian).
 * Returns { ids, gms, state (shifted, frame), frame, solve: { iterations, residualPos, residualVel, J, Jinv,
 * Xraw (Interloper epoch state before shift), history } }.
 */
let _ilCache = new Map();
export function interloperSystemRef(p = interloperParams(), { frame = 'game', tolPos = TOL_POS } = {}) {
  const key = JSON.stringify([p, tolPos]);
  let core = _ilCache.get(key);
  if (!core) { core = solveInterloper(p, tolPos); _ilCache.set(key, core); }
  let state = baryShift(core.raw12, core.gms);
  if (frame === 'game') state = eclToGame(state);
  return { ids: [...IDS, 'interloper'], gms: core.gms, state, frame, solve: core.solve };
}

function solveInterloper(p, tolPos) {
  const raw11 = rawEpochState();
  const gmI = p.mass_jupiters * p.gm_jupiter_km3s2 * 1e9;
  const gms12 = Float64Array.from([...IDS.map(id => GM[id]), gmI]);
  const tca = jdToT(p.t_ca_jd_tdb), d = p.d_ca_au * p.au_km * 1e3, vr = p.v_rel_kms * 1e3;
  const { u, w } = interloperDirections(p);
  const target = Float64Array.from([...scl(u, d), ...scl(w, vr)]);
  // First guess: real system to t_ca, put the Interloper at the conditions, integrate all 12 bodies back to t=0.
  const real = dop853(nbodyRhs(gms12.subarray(0, 11)), 0, raw11, tca, { atol: atolFor(11, tolPos), h0: 600 }).y;
  const s = new Float64Array(72); s.set(real);
  for (let k = 0; k < 6; k++) s[66 + k] = real[18 + k] + target[k];
  const back = dop853(nbodyRhs(gms12), tca, s, 0, { atol: atolFor(12, tolPos), h0: 600 }).y;
  let X = Array.from(back.subarray(66, 72));
  const history = [];
  let R = residualAt(raw11, gms12, X, tca, target, tolPos), J = null, it = 0;
  const rn = r => [Math.hypot(r[0], r[1], r[2]), Math.hypot(r[3], r[4], r[5])];
  history.push(rn(R.res));
  // Newton with a central-difference Jacobian, re-used (chord iteration) while it keeps converging fast.
  // Stops at |dr| < 1 cm and |dv| < 1e-8 m/s (100x and 100x inside the contract), or when the residual stops
  // falling (the integration noise floor, about 1e-3 m / 1e-9 m/s at TOL_POS).
  let prevNorm = Infinity, stall = 0;
  for (; it < 25; it++) {
    const [ep, ev] = rn(R.res);
    if (ep < 1e-2 && ev < 1e-8) break;
    const nrm = ep / 1e3 + ev / 1e-3;
    if (nrm > 0.5 * prevNorm) { if (++stall >= 2) break; } else stall = 0;
    if (!J || nrm > 0.01 * prevNorm) {
      J = Array.from({ length: 6 }, () => new Array(6).fill(0));
      for (let c = 0; c < 6; c++) {
        const dx = c < 3 ? 1e3 : 1e-3;
        const Xp = X.slice(), Xm = X.slice(); Xp[c] += dx; Xm[c] -= dx;
        const rp = residualAt(raw11, gms12, Xp, tca, target, tolPos).res, rm = residualAt(raw11, gms12, Xm, tca, target, tolPos).res;
        for (let r = 0; r < 6; r++) J[r][c] = (rp[r] - rm[r]) / (2 * dx);
      }
    }
    prevNorm = nrm;
    const dX = solve6(J, Array.from(R.res, v => -v));
    X = X.map((v, k) => v + dX[k]);
    R = residualAt(raw11, gms12, X, tca, target, tolPos);
    history.push(rn(R.res));
  }
  const [residualPos, residualVel] = rn(R.res);
  const raw12 = new Float64Array(72); raw12.set(raw11); raw12.set(X, 66);
  return { gms: gms12, raw12, solve: { iterations: it, residualPos, residualVel, J, Jinv: J && invert6(J), Xraw: X, history, tca, target } };
}

// ------------------------------------------------------------------------------------------ closest approach
/**
 * Local minima of |r_a - r_b| over the dense solution: roots of g = (r_a - r_b).(v_a - v_b) going - to +,
 * bracketed per step at 8 sub-samples and refined by bisection + secant (Illinois) to |dt| < 1e-4 s.
 * Also returns the end points (the span limits) as candidates. Returns { minima: [{t, d}], global: {t, d} }.
 */
export function approaches(dense, a, b) {
  const g = t => { const A = dense.body(t, a), B = dense.body(t, b); const dr = sub(A.r, B.r); return { g: dot(dr, sub(A.v, B.v)), d: norm(dr) }; };
  const minima = [];
  const t0s = dense.t0, hs = dense.h;
  let tp = t0s[0], gp = g(tp).g;
  for (let k = 0; k < t0s.length; k++) {
    for (let q = 1; q <= 8; q++) {
      const t = t0s[k] + hs[k] * q / 8, gt = g(t).g;
      if (gp < 0 && gt >= 0) minima.push(refine(g, tp, t, gp, gt));
      tp = t; gp = gt;
    }
  }
  const ends = [dense.tStart, dense.tEnd].map(t => ({ t, d: g(t).d, end: true }));
  const all = [...minima, ...ends];
  const global = all.reduce((m, x) => (x.d < m.d ? x : m), all[0]);
  return { minima, global };
}
function refine(g, a, b, ga, gb) {
  let side = 0;
  for (let k = 0; k < 200 && Math.abs(b - a) > 1e-4; k++) {
    let c = (a * gb - b * ga) / (gb - ga);
    if (!(c > Math.min(a, b) && c < Math.max(a, b))) c = 0.5 * (a + b);
    const gc = g(c).g;
    if ((gc < 0) === (ga < 0)) { a = c; ga = gc; if (side === -1) gb /= 2; side = -1; }
    else { b = c; gb = gc; if (side === 1) ga /= 2; side = 1; }
  }
  const t = Math.abs(ga) < Math.abs(gb) ? a : b;
  return { t, d: g(t).d };
}

// ------------------------------------------------------------------------------------------ calendar
/** 'YYYY-MM-DD[THH:MM[:SS]]' (Gregorian, read as TDB) -> JD (Meeus, Astronomical Algorithms, ch. 7). */
export function dateToJd(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}(?:\.\d*)?))?)?$/.exec(s);
  if (!m) throw new Error('bad date ' + s);
  let Y = +m[1], M = +m[2];
  const D = +m[3] + ((+(m[4] || 0)) + (+(m[5] || 0)) / 60 + (+(m[6] || 0)) / 3600) / 24;
  if (M <= 2) { Y -= 1; M += 12; }
  const A = Math.floor(Y / 100), B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (Y + 4716)) + Math.floor(30.6001 * (M + 1)) + D + B - 1524.5;
}
/** Game time of a date: whole-day JD first, then the seconds of the day added in seconds (no JD-fraction roundoff). */
export function dateToT(s) {
  const [d, hms = '00:00'] = s.split('T');
  const [h, mi, se = 0] = hms.split(':').map(Number);
  return jdToT(dateToJd(d)) + h * 3600 + mi * 60 + se;
}

// ------------------------------------------------------------------------------------------ invariants
/** GM-weighted energy (sum GM v^2/2 - sum GM_i GM_j / r) and angular momentum vector (sum GM r x v). */
export function invariants(gms, y) {
  const N = gms.length;
  let E = 0; const L = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const v = vel(y, i), r = pos(y, i);
    E += 0.5 * gms[i] * dot(v, v);
    const l = cross(r, v); L[0] += gms[i] * l[0]; L[1] += gms[i] * l[1]; L[2] += gms[i] * l[2];
    for (let j = i + 1; j < N; j++) E -= gms[i] * gms[j] / norm(sub(pos(y, j), r));
  }
  return { E, L };
}
