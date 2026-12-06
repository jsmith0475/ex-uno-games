// Flying in n-body gravity (phase E3, docs/NBODY_FLIGHT.md, sections A1 to A6). Pure simulation (no DOM).
//
//   NBodyEphemeris   where the bodies are: the n-body core (integrator.js) from the C1 states at t = 0 (initial.js),
//                    integrated on one fixed grid and read back from baked chunks (EphemerisTable). Behind the
//                    ephemeris-provider seam (js/core/ephemeris.js).
//   NBodyGravity     what pulls on a vessel: the central pull of its body plus the tidal pull of every other body.
//                    Behind the gravity-model seam (js/core/gravity.js); vessel.js's kick-drift-kick step feels it.
//   NBodyTrajectory  rails ("symplectic rails"): a vessel is a test particle moved by a Wisdom-Holman split (exact
//                    Kepler drift about its body, kicks from the tidal term) composed to 6th order, on a step grid
//                    fixed at the moment it went onto rails. Behind the trajectory-provider seam.
//   propagate        the same stepper as a stand-alone function (map previews, targeting).
//   setGravityMode   switches a system (and a World) between patched conics and n-body.
//
// Precision. Barycentric coordinates are 1e11 to 1e12 m (resolution ~1e-5 to 1e-4 m). Nothing here adds a vessel's
// local position to a barycentric one: positions of bodies relative to each other are interpolated from differences
// of the stored samples (EphemerisTable._interp with a reference body), then the vessel's local position is added.
import { Vector3 } from '../../lib/three.module.min.js';
import { Orbit } from '../orbit.js';
import { CONIC_EPHEMERIS } from '../ephemeris.js';
import { CENTRAL_GRAVITY } from '../gravity.js';
import { CONIC_TRAJECTORY } from '../trajectory_provider.js';
import { NBody, SCHEMES, DEFAULT_SCHEME } from './integrator.js';
import { systemFromGame } from './initial.js';
import { EphemerisTable } from './ephemeris.js';

const TAU = 2 * Math.PI;

// =============================================================================================== ephemeris
/**
 * Body ephemeris from the n-body core. The whole system is integrated from the C1 states at t = 0 with `scheme` and
 * step `h`, sampled every `sampleDt`, in chunks of `chunkSamples` samples. The integrator's full state (positions,
 * velocities and their compensated-summation terms) is saved at every chunk boundary, so a chunk is always
 * integrated from the same checkpoint in the same steps: the same t gives the same answer to the bit, whatever was
 * read before. At most `maxChunks` baked chunks are kept (least recently used dropped); checkpoints are kept.
 *
 * Times before 0 are integrated backwards from t = 0 on the mirrored grid (same steps with h < 0), with checkpoints
 * the same way. The scheme is symmetric, so this is the same model run the other way, not an extrapolation.
 *
 * Reaching a time far from any checkpoint costs integration up to it the first time: about 0.9 s of computer time
 * per simulated year for the stock system (docs/NBODY.md); after that the checkpoints make every chunk cost the
 * same (one chunk, 10 days by default).
 */
export class NBodyEphemeris {
  constructor(system, { h = 360, sampleDt = 1800, scheme = DEFAULT_SCHEME, chunkSamples = 96, maxChunks = 32, sys = null } = {}) {
    this.kind = 'nbody';
    const s = sys || systemFromGame(system, 0);
    if ((s.t ?? 0) !== 0) throw new Error('NBodyEphemeris: the starting states must be at t = 0');
    const sub = Math.round(sampleDt / h);
    if (!(sub >= 1) || Math.abs(sub * h - sampleDt) > 1e-9 * sampleDt) throw new Error('NBodyEphemeris: sampleDt must be a whole number of steps h');
    this.ids = s.ids.slice();
    this.n = this.ids.length;
    this.parents = Int32Array.from(s.parents);
    this.gms = Float64Array.from(s.gms);
    this.periods = s.periods || [];
    this.h = sampleDt / sub;
    this.sub = sub;
    this.sampleDt = sampleDt;
    this.scheme = scheme;
    this.chunkSamples = chunkSamples;
    this.span = chunkSamples * sampleDt;
    this.maxChunks = maxChunks;
    this._index = new Map(this.ids.map((id, k) => [id, k]));
    this._cp = new Map([[0, { state: Float64Array.from(s.state), comp: new Float64Array(6 * this.n) }]]);
    this._chunks = new Map();       // chunk index -> EphemerisTable (insertion order = least recently used first)
    this._lastJ = NaN; this._lastT = null;
    this._raC = -1; this._raT = NaN; this._ra = new Float64Array(3 * this.n);
    this.stats = { chunksBaked: 0, steps: 0, bakeMs: 0 };
  }

  /** Index of a body (Body object, id or index) in the n-body state. */
  index(body) {
    const id = body && typeof body === 'object' ? body.id : body;
    const k = typeof id === 'number' ? id : this._index.get(id);
    if (k === undefined || k < 0 || k >= this.n) throw new Error(`NBodyEphemeris: unknown body '${id}'`);
    return k;
  }

  /** The baked chunk (EphemerisTable) that answers for time t. */
  table(t) {
    if (!Number.isFinite(t)) throw new RangeError(`NBodyEphemeris: time ${t} is not finite`);
    const j = Math.floor(t / this.span);
    if (j === this._lastJ) return this._lastT;
    let tb = this._chunks.get(j);
    if (tb) { this._chunks.delete(j); this._chunks.set(j, tb); } else tb = this._bake(j);
    this._lastJ = j; this._lastT = tb;
    return tb;
  }

  _nbodyAt(cp, t) {
    const nb = new NBody(this.gms, cp.state, t);
    nb._comp.set(cp.comp);
    nb._shadow.set(nb.state);
    return nb;
  }

  // integrate one chunk from the boundary b0 to b0 + dir; `record` (optional) receives the samples
  _run(b0, dir, record) {
    const nb = this._nbodyAt(this._cp.get(b0), b0 * this.span);
    const hs = dir * this.h, n = this.n, cs = this.chunkSamples;
    const put = m => {
      if (!record) return;
      const idx = dir > 0 ? m : cs - m, o = idx * n * 3, st = nb.state;
      for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) { record.pos[o + 3 * i + q] = st[6 * i + q]; record.vel[o + 3 * i + q] = st[6 * i + 3 + q]; }
    };
    put(0);
    for (let m = 1; m <= cs; m++) {
      for (let k = 0; k < this.sub; k++) nb.step(hs, this.scheme);
      put(m);
    }
    this.stats.steps += cs * this.sub;
    const b1 = b0 + dir;
    if (!this._cp.has(b1)) this._cp.set(b1, { state: Float64Array.from(nb.state), comp: Float64Array.from(nb._comp) });
  }

  _bake(j) {
    const start = Date.now();
    // from the nearest checkpoint on the way out from t = 0 (forwards for j >= 0, backwards before)
    if (j >= 0) { let b = j; while (!this._cp.has(b)) b--; while (b < j) this._run(b++, 1, null); }
    else { let b = j + 1; while (!this._cp.has(b)) b++; while (b > j + 1) this._run(b--, -1, null); }
    const count = this.chunkSamples + 1, N3 = this.n * 3;
    const rec = { pos: new Float64Array(count * N3), vel: new Float64Array(count * N3) };
    if (j >= 0) this._run(j, 1, rec); else this._run(j + 1, -1, rec);
    const tb = new EphemerisTable({
      ids: this.ids, parents: this.parents, gms: this.gms, t0: j * this.span, dt: this.sampleDt, count,
      pos: rec.pos, vel: rec.vel, meta: { scheme: this.scheme, h: this.h, sampleDt: this.sampleDt, chunk: j },
    });
    this._chunks.set(j, tb);
    while (this._chunks.size > this.maxChunks) this._chunks.delete(this._chunks.keys().next().value);
    this.stats.chunksBaked++;
    this.stats.bakeMs += Date.now() - start;
    return tb;
  }

  /**
   * The checkpoint nearest to t on the way out from t = 0 (for a save): { b, state, comp }. Integration is
   * deterministic, so a checkpoint saved and loaded again is exactly the one a run from t = 0 would make.
   */
  checkpointFor(t) {
    let b = Math.floor(t / this.span);
    if (b < 0) b++;
    if (b >= 0) { while (!this._cp.has(b)) b--; } else { while (!this._cp.has(b)) b++; }
    const cp = this._cp.get(b);
    return { b, n: this.n, state: Array.from(cp.state), comp: Array.from(cp.comp) };
  }

  /** Take a checkpoint from checkpointFor() (a loaded save), so reaching its time needs no integration from 0. */
  addCheckpoint(j) {
    if (!j || j.n !== this.n || !Number.isInteger(j.b) || j.state.length !== 6 * this.n) return false;
    if (!this._cp.has(j.b)) this._cp.set(j.b, { state: Float64Array.from(j.state), comp: Float64Array.from(j.comp) });
    return true;
  }

  /** Bytes held: baked chunks (positions, velocities, rebuilt accelerations) and checkpoints. */
  get byteSize() {
    let b = 0;
    for (const tb of this._chunks.values()) b += tb.pos.byteLength * 3;
    return b + this._cp.size * 12 * this.n * 8;
  }

  // ---- the ephemeris-provider contract (docs/ENGINE_SEAMS.md)
  posAt(body, t, out = new Vector3()) { return this.table(t).posAt(this.index(body), t, out); }
  velAt(body, t, out = new Vector3()) { return this.table(t).velAt(this.index(body), t, out); }
  globalPosAt(body, t, out = new Vector3()) { return this.table(t).globalPosAt(this.index(body), t, out); }
  globalVelAt(body, t, out = new Vector3()) { return this.table(t).globalVelAt(this.index(body), t, out); }

  /** Position of body a relative to body b (indices), interpolated from sample differences. */
  relPos(a, b, t, out = new Vector3()) { return this.table(t)._interp(a, b, t, false, out); }
  relVel(a, b, t, out = new Vector3()) { return this.table(t)._interp(a, b, t, true, out); }

  /**
   * Positions of every body relative to body c at time t, as [x0, y0, z0, x1, ...] (a shared buffer: copy it to
   * keep it). The same arithmetic as EphemerisTable's quintic read-back, so equal to the bit to relPos.
   */
  relAll(c, t) {
    if (c === this._raC && t === this._raT) return this._ra;
    const tb = this.table(t), out = this._ra, n = this.n;
    let tt = t;
    if (tt > tb.t1) tt = tb.t1; else if (tt < tb.t0) tt = tb.t0;
    let k = Math.floor((tt - tb.t0) / tb.dt);
    if (k > tb.count - 2) k = tb.count - 2;
    if (k < 0) k = 0;
    const s = (tt - (tb.t0 + k * tb.dt)) / tb.dt, D = tb.dt;
    const s2 = s * s, s3 = s2 * s, s4 = s3 * s, s5 = s4 * s;
    const h1 = s - 6 * s3 + 8 * s4 - 3 * s5;
    const h2 = 0.5 * s2 - 1.5 * s3 + 1.5 * s4 - 0.5 * s5;
    const h3 = 0.5 * s3 - s4 + 0.5 * s5;
    const h4 = -4 * s3 + 7 * s4 - 3 * s5;
    const h5 = 10 * s3 - 15 * s4 + 6 * s5;
    const N3 = n * 3, P = tb.pos, V = tb.vel, A = tb.acc, o0 = k * N3, o1 = o0 + N3;
    for (let i = 0; i < n; i++) {
      for (let q = 0; q < 3; q++) {
        const a = 3 * i + q, b = 3 * c + q;
        const p0 = P[o0 + a] - P[o0 + b], v0 = V[o0 + a] - V[o0 + b], a0 = A[o0 + a] - A[o0 + b];
        const p1 = P[o1 + a] - P[o1 + b], v1 = V[o1 + a] - V[o1 + b], a1 = A[o1 + a] - A[o1 + b];
        out[a] = p0 + h5 * (p1 - p0) + D * (h1 * v0 + h4 * v1) + D * D * (h2 * a0 + h3 * a1);
      }
    }
    this._raC = c; this._raT = t;
    return out;
  }
}

/**
 * Tidal acceleration on a test particle at (x, y, z) relative to body c at time t: sum over the other bodies k of
 * GM_k [ (r_k - r)/|r_k - r|^3 - r_k/|r_k|^3 ], r_k the position of body k relative to body c. Writes out[0..2].
 */
function tidal(eph, c, x, y, z, t, out) {
  const R = eph.relAll(c, t), g = eph.gms, n = eph.n;
  let ax = 0, ay = 0, az = 0;
  for (let k = 0; k < n; k++) {
    if (k === c) continue;
    const bx = R[3 * k], by = R[3 * k + 1], bz = R[3 * k + 2];
    const dx = bx - x, dy = by - y, dz = bz - z;
    const d2 = dx * dx + dy * dy + dz * dz, b2 = bx * bx + by * by + bz * bz;
    const fd = g[k] / (d2 * Math.sqrt(d2)), fb = g[k] / (b2 * Math.sqrt(b2));
    ax += dx * fd - bx * fb; ay += dy * fd - by * fb; az += dz * fd - bz * fb;
  }
  out[0] = ax; out[1] = ay; out[2] = az;
  return out;
}

// =============================================================================================== gravity
/** The central pull of the vessel's body (same arithmetic as CentralGravity) plus the tidal pull of every other body. */
export class NBodyGravity {
  constructor(ephemeris) {
    this.kind = 'nbody';
    this.perturbs = true;
    this.ephemeris = ephemeris;
    this._a = new Float64Array(3);
  }

  gm(body) { return body.gm; }

  centralFactor(body, R) { return -body.gm / (R * R * R); }

  perturbation(body, pos, t, out = new Vector3()) {
    const a = tidal(this.ephemeris, this.ephemeris.index(body), pos.x, pos.y, pos.z, t, this._a);
    return out.set(a[0], a[1], a[2]);
  }
}

// =============================================================================================== Kepler drift
// Stumpff functions c2(z) = (1 - cos sqrt z) / z, c3(z) = (sqrt z - sin sqrt z) / z^1.5 (and their z < 0 forms);
// series for |z| < 1 (last term ~ z^9 / 21!, far below round-off).
let _c2 = 0, _c3 = 0;
function stumpff(z) {
  if (z > -1 && z < 1) {
    let c2 = 1 / 3628800 - z * (1 / 479001600 - z * (1 / 87178291200 - z * (1 / 20922789888000 - z / 6402373705728000)));
    let c3 = 1 / 39916800 - z * (1 / 6227020800 - z * (1 / 1307674368000 - z * (1 / 355687428096000 - z / 121645100408832000)));
    c2 = 1 / 2 - z * (1 / 24 - z * (1 / 720 - z * (1 / 40320 - z * c2)));
    c3 = 1 / 6 - z * (1 / 120 - z * (1 / 5040 - z * (1 / 362880 - z * c3)));
    _c2 = c2; _c3 = c3;
  } else if (z > 0) {
    const sz = Math.sqrt(z), sh = Math.sin(0.5 * sz);
    _c2 = 2 * sh * sh / z;
    _c3 = (sz - Math.sin(sz)) / (z * sz);
  } else {
    const sz = Math.sqrt(-z), sh = Math.sinh(0.5 * sz);
    _c2 = 2 * sh * sh / -z;
    _c3 = (Math.sinh(sz) - sz) / (-z * sz);
  }
}

/**
 * Exact two-body drift, in place: s[o..o+5] = (r, v) relative to a point mass mu, moved by dt (either sign).
 * Universal variables (Battin), Laguerre-Conway iteration, Gauss f and g written as increments.
 */
export function keplerDrift(mu, s, o, dt) {
  if (dt === 0) return;
  const x = s[o], y = s[o + 1], z = s[o + 2], vx = s[o + 3], vy = s[o + 4], vz = s[o + 5];
  const r0 = Math.sqrt(x * x + y * y + z * z);
  const v2 = vx * vx + vy * vy + vz * vz;
  const sq = Math.sqrt(mu);
  const alpha = 2 / r0 - v2 / mu;
  const sig = (x * vx + y * vy + z * vz) / sq;
  const ar = 1 - alpha * r0;
  let tau = dt;
  if (alpha > 0) {                                  // closed: drop whole revolutions
    const T = TAU / (sq * alpha * Math.sqrt(alpha));
    if (Math.abs(tau) > T) tau -= T * Math.round(tau / T);
  }
  const target = sq * tau;
  // first guess: exact for a circle; elsewhere a reasonable start for the safeguarded iteration
  let chi;
  const dyn = r0 * Math.sqrt(r0 / mu);             // local dynamical time
  if (Math.abs(tau) < 0.5 * dyn) {
    // short drift (every rails step): second-order series in tau, dchi/dt = sqrt(mu)/r, d2chi/dt2 = -mu sig / r^3
    chi = target / r0 - 0.5 * mu * sig * tau * tau / (r0 * r0 * r0);
  } else if (alpha > 0) chi = target * alpha;
  else {
    const a = 1 / alpha;
    const sg = tau > 0 ? 1 : -1;
    chi = sg * Math.sqrt(-a) * Math.log((-2 * mu * alpha * tau) / (sig * sq + sg * Math.sqrt(-mu * a) * ar));
    if (!Number.isFinite(chi)) chi = target / r0;
  }
  let F = 0, Fp = r0;
  let it = 0;
  for (; it < 60; it++) {
    const zz = alpha * chi * chi;
    stumpff(zz);
    const c2 = _c2, c3 = _c3, chi2 = chi * chi;
    F = sig * chi2 * c2 + ar * chi2 * chi * c3 + r0 * chi - target;
    Fp = sig * chi * (1 - zz * c3) + ar * chi2 * c2 + r0;
    const Fpp = sig * (1 - zz * c2) + ar * chi * (1 - zz * c3);
    const nL = 5;
    const disc = Math.sqrt(Math.abs((nL - 1) * (nL - 1) * Fp * Fp - nL * (nL - 1) * F * Fpp));
    let d = nL * F / (Fp + (Fp >= 0 ? disc : -disc));
    if (!Number.isFinite(d)) d = F / Fp;
    chi -= d;
    if (Math.abs(d) <= 1e-15 * Math.abs(chi) || d === 0) break;
  }
  keplerDrift.iters += it + 1;
  keplerDrift.calls++;
  const zz = alpha * chi * chi;
  stumpff(zz);
  const chi2 = chi * chi;
  const r = sig * chi * (1 - zz * _c3) + ar * chi2 * _c2 + r0;
  const fm1 = -chi2 * _c2 / r0;                     // f - 1
  const g = tau - chi2 * chi * _c3 / sq;
  const fd = sq / (r * r0) * chi * (zz * _c3 - 1);
  const gdm1 = -chi2 * _c2 / r;                     // gdot - 1
  s[o] = x + (fm1 * x + g * vx);
  s[o + 1] = y + (fm1 * y + g * vy);
  s[o + 2] = z + (fm1 * z + g * vz);
  s[o + 3] = vx + (fd * x + gdm1 * vx);
  s[o + 4] = vy + (fd * y + gdm1 * vy);
  s[o + 5] = vz + (fd * z + gdm1 * vz);
}

keplerDrift.iters = 0;            // diagnostics: Laguerre-Conway iterations and calls (about 2 per call on rails)
keplerDrift.calls = 0;

// =============================================================================================== the rails stepper
// Wisdom-Holman split H = H_Kepler(about the current body) + H_tidal. The second-order step is
// K(h/2) D(h) K(h/2): K a kick from the tidal acceleration at the drift's end time, D an exact Kepler drift (which
// also moves the clock). The step is composed with symmetric weights (integrator.js SCHEMES); adjacent half kicks
// are merged and the force at a step's end is reused at the next step's start (cached by position and time).
// Choice of composition and step: see RAILS_SCHEME and STEPS_PER_ORBIT below, and the measurements in
// tests/unit/nbody_flight.test.js and the pull request.

/** Composition used on rails: Yoshida's 6th order (7 stages). */
export const RAILS_SCHEME = 'yoshida6';
/**
 * Steps per orbit. A Wisdom-Holman step's error scales as eps (h / T)^6 for a sixth-order composition, eps the ratio of
 * the tidal pull to the central one, so the steps per orbit follow eps^(1/6): STEPS_PER_ORBIT at eps = EPS_REF, and
 * never fewer than MIN_STEPS or more than MAX_STEPS. Measured (pull request): 16 steps reach the ephemeris floor in low
 * orbit (eps 1e-8); a high orbit at Pell (eps 0.08) needs about 64 for millimetres.
 */
export const STEPS_PER_ORBIT = 32;
const EPS_REF = 1e-3, MIN_STEPS = 16, MAX_STEPS = 128;

class Stepper {
  constructor(eph, scheme = RAILS_SCHEME) {
    const sc = SCHEMES[scheme];
    if (!sc) throw new Error(`NBodyTrajectory: unknown scheme '${scheme}'`);
    this.eph = eph;
    this.scheme = scheme;
    this.K = sc.K; this.D = sc.D; this.stages = sc.stages;
    this.cum = new Float64Array(sc.stages + 1);           // drift time fractions at each kick
    for (let j = 0; j < sc.stages; j++) this.cum[j + 1] = this.cum[j] + sc.D[j];
    this.cum[sc.stages] = 1;
    this._a = new Float64Array(3);
    this._key = new Float64Array(5).fill(NaN);           // c, x, y, z, t of the cached acceleration
    this.evals = 0;
  }

  _kick(c, s, t, w) {
    const k = this._key, a = this._a;
    if (!(k[0] === c && k[1] === s[0] && k[2] === s[1] && k[3] === s[2] && k[4] === t)) {
      tidal(this.eph, c, s[0], s[1], s[2], t, a);
      k[0] = c; k[1] = s[0]; k[2] = s[1]; k[3] = s[2]; k[4] = t;
      this.evals++;
    }
    s[3] += w * a[0]; s[4] += w * a[1]; s[5] += w * a[2];
  }

  /** Tidal acceleration at s[0..2] relative to body c at time t (shared buffer; cached like the kicks). */
  accel(c, s, t) {
    const k = this._key;
    if (!(k[0] === c && k[1] === s[0] && k[2] === s[1] && k[3] === s[2] && k[4] === t)) {
      tidal(this.eph, c, s[0], s[1], s[2], t, this._a);
      k[0] = c; k[1] = s[0]; k[2] = s[1]; k[3] = s[2]; k[4] = t;
      this.evals++;
    }
    return this._a;
  }

  /** One composed step of size h from time t, in place on s (6 numbers, relative to body index c of GM mu). The last
   *  kick is at time tEnd (t + h unless given: a substep ending on a node passes the node's own time). */
  step(c, mu, s, t, h, tEnd = t + h) {
    if (h === 0) return;
    const K = this.K, D = this.D, n = this.stages, cum = this.cum;
    this._kick(c, s, t, K[0] * h);
    for (let j = 0; j < n; j++) {
      keplerDrift(mu, s, 0, D[j] * h);
      this._kick(c, s, j === n - 1 ? tEnd : t + cum[j + 1] * h, K[j + 1] * h);
    }
  }
}

// =============================================================================================== a rails path
const BLOCK = 256;            // nodes per block (one checkpoint per block)
const MAX_BLOCKS = 24;        // blocks of nodes kept per path (6,144 nodes, 300 kB); others are recomputed on demand
const ENC_STEP = 0.1;         // as trajectory.js: sample step as a fraction of a child's dynamical time
const BISECT_TOL = 1e-5;      // s: events are bracketed this tightly (the spec asks for 1 ms)
const GOLD = 0.6180339887498949;
// Substeps of a fixed-grid step (see RailsPath._halvings): a step is cut into 2^m equal substeps when the osculating
// conic dips, during the step, to radii where the local step rule asks for less than H / SUB_SLACK; at most 2^SUB_MAX.
const SUB_SLACK = 2;
const SUB_MAX = 12;
const _st = new Float64Array(6);

/** Periapsis and apoapsis radii (Infinity for an open orbit) of the conic through state s about mu. */
function osculatingApsides(mu, s) {
  const [x, y, z, vx, vy, vz] = s;
  const hx = y * vz - z * vy, hy = z * vx - x * vz, hz = x * vy - y * vx;
  const p = (hx * hx + hy * hy + hz * hz) / mu;
  const alpha = 2 / Math.hypot(x, y, z) - (vx * vx + vy * vy + vz * vz) / mu;
  const e = Math.sqrt(Math.max(0, 1 - p * alpha));
  return { rp: p / (1 + e), ra: alpha > 0 && e < 1 ? p / (1 - e) : Infinity };
}

function quantizeDown(x) {
  // largest power of two <= x (deterministic: corrected after Math.log2)
  let p = Math.pow(2, Math.floor(Math.log2(x)));
  if (p > x) p /= 2; else if (2 * p <= x) p *= 2;
  return p;
}

/**
 * One patch of a test particle's motion about one body, on a step grid from `t0`. Nodes are computed in order from
 * the start and kept in blocks; every block has a checkpoint (its first node, the node before it, and the event-search
 * state), so a dropped block is recomputed to the same bits. The first event (sphere-of-influence exit or entry,
 * atmosphere entry, impact) is searched node by node as the path grows; the patch ends there and its successor (the
 * next patch, in the new body's frame) starts at the event time.
 *
 * Step grid. A closed orbit whose apoapsis is inside the sphere of influence gets a fixed step: its osculating period
 * at the start / STEPS_PER_ORBIT, no more than the body's own period about its parent / STEPS_PER_ORBIT (the tide
 * of the parent turns once per orbit of the body), and no more than ENC_STEP of the dynamical time of any child whose
 * band of radii meets the orbit's (so encounters are sampled as densely as trajectory.js samples them). Any other
 * path (escaping, hyperbolic, or reaching past the SOI) is "open": the step is chosen at each node from that node's
 * state, by the same rules with the local radius in place of the orbit, rounded down to a power of two of seconds.
 * On the fixed grid, a step that the node's osculating conic carries down to a low radius (a periapsis passage of an
 * eccentric orbit) is cut into 2^m equal substeps, m decided from that node alone (_halvings): nodes stay where they
 * are, and the orbit's other steps, and every near-circular orbit, are unchanged.
 * Either way the grid depends only on the start, never on how the path is read.
 */
class RailsPath {
  constructor(prov, body, t0, state, plan = null) {
    this.prov = prov;
    const eph = prov.eph;
    this.body = body;
    this.c = eph.index(body);
    this.mu = body.gm;
    this.t0 = t0;
    this.s0 = Float64Array.from(state);
    const [x, y, z, vx, vy, vz] = this.s0;
    const r = Math.hypot(x, y, z), v = Math.hypot(vx, vy, vz);
    const alpha = 2 / r - v * v / this.mu;
    const children = body.children || [];
    this.kidBodies = children;
    this.kids = children.map(ch => eph.index(ch));
    this.kidSoi = Float64Array.from(children, ch => ch.soi);
    this.soi = body.parent ? body.soi : Infinity;
    this.fixed = false;
    this.H = 0;
    if (plan) { this.fixed = plan.fixed; this.H = plan.H; this.eps = plan.eps; }
    else if (alpha > 0) {
      const a = 1 / alpha;
      const hx = y * vz - z * vy, hy = z * vx - x * vz, hz = x * vy - y * vx;
      const e = Math.sqrt(Math.max(0, 1 - (hx * hx + hy * hy + hz * hz) / this.mu * alpha));
      const ra = a * (1 + e), rp = a * (1 - e);
      if (ra < this.soi) {
        this.eps = this._eps(rp, ra, t0);
        let H = TAU * Math.sqrt(a * a * a / this.mu) / this._steps(this.eps);
        if (body.orbit) H = Math.min(H, body.orbit.period / prov.stepsPerOrbit);
        H = Math.min(H, this._kidLimit(rp * 0.8, ra * 1.25, t0));
        this.fixed = true;
        this.H = H;
      }
    }
    // atmosphere / impact radius, decided at the start of the patch as trajectory.js decides it
    const Ratmo = body.atmo ? body.radius + body.atmo.height : body.radius;
    if (plan) { this.Rev = plan.Rev; this.evType = plan.evType; }
    else if (body.atmo && r >= Ratmo * (1 - 1e-9)) { this.Rev = Ratmo; this.evType = 'atmo'; }
    else { this.Rev = body.radius; this.evType = 'impact'; }
    // node storage
    this.blocks = new Map();      // block index -> { t: Float64Array(BLOCK), s: Float64Array(6 BLOCK) }
    this.cps = [];                // per block: { t, s (node b*BLOCK), prev, prevT (node before), armed }
    this.base = 0;                // first block whose nodes can be computed (> 0 only for a path restored from a save)
    this.nodes = 0;               // nodes computed so far (the frontier is node nodes-1)
    this.lastT = t0;              // latest time handed out to the World (blocks around it are kept)
    this.event = null;            // { t, type, next } once found
    this.scanned = 0;             // the steps before node `scanned` have been searched for events
    this._succ = null;
    this._recent = -1;
    this.armed = new Uint8Array(this.kids.length);
    if (plan) return;                                   // fromAnchor() fills in the rest
    this._pushNode(t0, this.s0);
    // events at the very start, as trajectory.js: below the surface, or outside the SOI moving outward
    if (this.evType === 'impact' && r <= body.radius) this.event = { t: t0, type: 'impact', next: null };
    else if (body.parent && r > this.soi && x * vx + y * vy + z * vz > 0) this.event = { t: t0, type: 'exit', next: body.parent };
    for (let k = 0; k < this.kids.length; k++) if (this._kidDist(k, this.s0, t0) > 0) this.armed[k] = 1;
    this.cps[0].armed = Uint8Array.from(this.armed);
  }

  // smallest ENC_STEP dynamical time of the children whose band of radii meets [lo, hi]. A child's band is its table
  // orbit's [periapsis, apoapsis] widened to its distance at t (n-body moons wander out of their table orbit's band)
  _kidLimit(lo, hi, t) {
    let H = Infinity;
    const R = this.kids.length ? this.prov.eph.relAll(this.c, t) : null;
    for (let j = 0; j < this.kids.length; j++) {
      const ch = this.kidBodies[j], i = this.kids[j];
      const d = Math.hypot(R[3 * i], R[3 * i + 1], R[3 * i + 2]);
      const cLo = ch.orbit ? Math.min(ch.orbit.periapsis, d) : d, cHi = ch.orbit ? Math.max(ch.orbit.apoapsis, d) : d;
      if (hi >= cLo - ch.soi && lo <= cHi + ch.soi) H = Math.min(H, ENC_STEP * Math.sqrt(cLo * cLo * cLo / this.mu));
    }
    return H;
  }

  /**
   * Rough ratio of the largest tidal or third-body pull to the central pull, for a vessel between radii lo and hi at
   * time t: bodies farther than 2 hi as tides at hi, 2 GM_k hi / d_k^3; nearer children as direct pulls across the
   * smallest gap between the vessel's band and the child (never less than the child's SOI), GM_c / gap^2.
   */
  _eps(lo, hi, t) {
    const eph = this.prov.eph, R = eph.relAll(this.c, t), g = eph.gms;
    let e = 0;
    for (let k = 0; k < eph.n; k++) {
      if (k === this.c) continue;
      const d = Math.hypot(R[3 * k], R[3 * k + 1], R[3 * k + 2]);
      const j = this.kids.indexOf(k);
      if (j < 0 || d > 2 * hi) { e += 2 * g[k] * hi * hi * hi / (this.mu * d * d * d); continue; }
      const rc = d < lo ? lo : d > hi ? hi : d;
      const gap = Math.max(Math.abs(d - rc), this.kidSoi[j]);
      e += g[k] * rc * rc / (this.mu * gap * gap);
    }
    return e;
  }

  _steps(eps) {
    const n = Math.ceil(this.prov.stepsPerOrbit * Math.pow(eps / EPS_REF, 1 / 6));
    return n < MIN_STEPS ? MIN_STEPS : n > MAX_STEPS ? MAX_STEPS : n;
  }

  /** Step from a node in state s at time t. */
  _stepSize(s, t) {
    if (this.fixed) return this.H;
    const r = Math.hypot(s[0], s[1], s[2]), v = Math.hypot(s[3], s[4], s[5]);
    const N = this._steps(this._eps(r, r, t));
    let h = TAU * Math.sqrt(r * r * r / this.mu) / N;
    if (v > 0) h = Math.min(h, 6.4 * r / v / N);
    h = Math.min(h, this._kidLimit(r * 0.8, r * 1.25, t));
    if (this.body.orbit) h = Math.min(h, this.body.orbit.period / this.prov.stepsPerOrbit);
    return quantizeDown(Math.max(h, 1 / 1024));
  }

  _next(t, h, k1) { return this.fixed ? this.t0 + k1 * this.H : t + h; }

  /**
   * Fixed grid only: how many times the step H from a node in state s at time t is halved (0: one whole step). H is
   * set from the whole orbit (period / steps), but a Wisdom-Holman step is only accurate while it is short against
   * the local dynamical time; on an eccentric orbit that is ~ sqrt(rp^3 / mu) at periapsis, far shorter than the
   * period / steps. So the smallest radius the node's osculating conic reaches during the step (the periapsis if
   * the conic passes it, else the nearer end) is found, the open-path step rule (_stepSize) is applied there, and H
   * is halved until it is within SUB_SLACK of that. A function of the node alone: the grid, and every state read
   * from it, stay independent of how the path is read. Near-circular orbits get 0 (the plain fixed step).
   */
  _halvings(s, t) {
    const mu = this.mu, H = this.H;
    const r0 = Math.hypot(s[0], s[1], s[2]), v2 = s[3] * s[3] + s[4] * s[4] + s[5] * s[5];
    const rv = s[0] * s[3] + s[1] * s[4] + s[2] * s[5];
    const alpha = 2 / r0 - v2 / mu;
    let rmin = r0;
    if (alpha > 0) {
      const a = 1 / alpha, ec = 1 - r0 * alpha, es = rv / Math.sqrt(mu * a), e = Math.hypot(ec, es);
      const n = alpha * Math.sqrt(mu * alpha);                   // mean motion
      const M0 = Math.atan2(es, ec) - es;                        // mean anomaly, (-pi - e, pi + e)
      let toPeri = (-M0) % TAU; if (toPeri < 0) toPeri += TAU;  // mean anomaly left to the next periapsis
      if (toPeri <= n * H) rmin = a * (1 - e);
      else {
        // no periapsis passage in the step: r is smallest at an end. Kepler's equation for the end (Newton, Danby's start)
        let M = (M0 + n * H) % TAU; if (M > Math.PI) M -= TAU; else if (M < -Math.PI) M += TAU;
        let E = M + 0.85 * e * (M >= 0 ? 1 : -1);
        for (let k = 0; k < 50; k++) {
          const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
          E -= d;
          if (!(Math.abs(d) > 1e-12)) break;
        }
        const r1 = a * (1 - e * Math.cos(E));
        if (r1 < rmin) rmin = r1;
      }
    } else if (rv < 0) rmin = osculatingApsides(mu, s).rp;      // open conic inbound: it may reach periapsis
    // nothing below the atmosphere / surface is ever flown (the path ends there), so it never sets the substeps
    const floor = r0 < this.Rev ? r0 : this.Rev;
    if (!(rmin > floor)) rmin = floor;
    const vmax = Math.sqrt(Math.max(0, v2 + 2 * mu * (1 / rmin - 1 / r0)));
    let h = TAU * rmin * Math.sqrt(rmin / mu);
    if (vmax > 0) h = Math.min(h, 6.4 * rmin / vmax);
    h = SUB_SLACK * h / this._steps(this._eps(rmin, rmin, t));
    let m = 0;
    while (m < SUB_MAX && H > h * Math.pow(2, m)) m++;
    return m;
  }

  /** One step of the grid, in place on s: from a node at time t to the next (h long), in 2^m substeps on a fixed grid. */
  _step(s, t, h) {
    const st = this.prov.stepper;
    const m = this.fixed ? this._halvings(s, t) : 0;
    if (m === 0) { st.step(this.c, this.mu, s, t, h); return; }
    const n = Math.pow(2, m), hs = h / n;
    for (let j = 0; j < n; j++) st.step(this.c, this.mu, s, t + j * hs, hs, j === n - 1 ? t + h : t + (j + 1) * hs);
  }

  /** Part of a step, in place on s: from a node at time tk to t (tk < t < next node), on the same substeps as _step. */
  _partial(s, tk, t) {
    const st = this.prov.stepper;
    const m = this.fixed ? this._halvings(s, tk) : 0;
    if (m === 0) { st.step(this.c, this.mu, s, tk, t - tk); return; }
    const n = Math.pow(2, m), hs = this.H / n;
    let j = Math.floor((t - tk) / hs);
    if (j > n - 1) j = n - 1;
    for (let i = 0; i < j; i++) st.step(this.c, this.mu, s, tk + i * hs, hs, tk + (i + 1) * hs);
    const ts = tk + j * hs;
    if (t > ts) st.step(this.c, this.mu, s, ts, t - ts);
  }

  _pushNode(t, s) {
    const k = this.nodes, b = Math.floor(k / BLOCK), i = k - b * BLOCK;
    let bl = this.blocks.get(b);
    if (!bl) { bl = { t: new Float64Array(BLOCK), s: new Float64Array(6 * BLOCK) }; this.blocks.set(b, bl); }
    bl.t[i] = t;
    bl.s.set(s, 6 * i);
    if (i === 0) {
      let prev = null, prevT = null;
      if (k > 0) { prev = this._nodeState(k - 1, new Float64Array(6)); prevT = this._nodeTime(k - 1); }
      this.cps[b] = { t, s: Float64Array.from(s), prev, prevT, armed: null };
    }
    this.nodes = k + 1;
    this._trim();
  }

  _trim() {
    while (this.blocks.size > MAX_BLOCKS) {
      const keepA = Math.floor(this._nodeIndex(this.lastT, true) / BLOCK), keepB = Math.floor((this.nodes - 1) / BLOCK);
      let worst = -1, wd = -1;
      for (const b of this.blocks.keys()) {
        if (b === keepA || b === keepB || b === keepB - 1 || b === this._recent) continue;
        const d = b < keepA ? (keepA - b) * 4 : b - keepA;          // drop the past first
        if (d > wd) { wd = d; worst = b; }
      }
      if (worst < 0) return;
      this.blocks.delete(worst);
    }
  }

  // the block of nodes b, recomputed from its checkpoint if it was dropped
  _blockOf(b) {
    let bl = this.blocks.get(b);
    if (bl) return bl;
    if (b < this.base) throw new RangeError('NBodyTrajectory: that part of the path was not kept in the save');
    const cp = this.cps[b];
    bl = { t: new Float64Array(BLOCK), s: new Float64Array(6 * BLOCK) };
    const s = Float64Array.from(cp.s);
    let t = cp.t;
    const last = Math.min(BLOCK, this.nodes - b * BLOCK);
    bl.t[0] = t; bl.s.set(s, 0);
    for (let i = 1; i < last; i++) {
      const h = this._stepSize(s, t);
      this._step(s, t, h);
      t = this._next(t, h, b * BLOCK + i);
      bl.t[i] = t; bl.s.set(s, 6 * i);
    }
    this.blocks.set(b, bl);
    this._recent = b;
    this._trim();
    return bl;
  }

  _nodeTime(k) {
    if (this.fixed) return this.t0 + k * this.H;
    const b = Math.floor(k / BLOCK);
    if (b < this.base && k === this.base * BLOCK - 1) return this.cps[this.base].prevT;
    return this._blockOf(b).t[k - b * BLOCK];
  }

  _nodeState(k, out) {
    const b = Math.floor(k / BLOCK);
    if (b < this.base && k === this.base * BLOCK - 1) { out.set(this.cps[this.base].prev); return out; }
    const bl = this._blockOf(b), o = 6 * (k - b * BLOCK);
    for (let q = 0; q < 6; q++) out[q] = bl.s[o + q];
    return out;
  }

  // index of the last computed node at or before t (the first available node if t is before it)
  _nodeIndex(t, noRestore = false) {
    const first = this.base * BLOCK, N = this.nodes;
    if (this.fixed) {
      let k = Math.floor((t - this.t0) / this.H);
      if (!(k >= first)) return first;
      if (k > N - 1) k = N - 1;
      while (k > first && this.t0 + k * this.H > t) k--;
      while (k < N - 1 && this.t0 + (k + 1) * this.H <= t) k++;
      return k;
    }
    let lo = this.base, hi = this.cps.length - 1;
    if (!(t > this.cps[lo].t)) return first;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.cps[m].t <= t) lo = m; else hi = m - 1; }
    const b = lo;
    if (noRestore && !this.blocks.has(b)) return b * BLOCK;
    const bl = this._blockOf(b);
    const last = Math.min(BLOCK, N - b * BLOCK) - 1;
    let i = 0;
    while (i < last && bl.t[i + 1] <= t) i++;
    return b * BLOCK + i;
  }

  /** Compute one more node, and search its step for events while none has been found. */
  _grow() {
    const k = this.nodes - 1;
    const s = this._nodeState(k, new Float64Array(6));
    const t = this._nodeTime(k);
    const h = this._stepSize(s, t);
    this._step(s, t, h);
    this._pushNode(this._next(t, h, k + 1), s);
    if (!this.event) {
      this._scanStep(k);
      this.scanned = k + 1;
    }
    const cp = this.cps[Math.floor((k + 1) / BLOCK)];
    if (cp.armed === null) cp.armed = Uint8Array.from(this.armed);
  }

  /** Grow until the last node's time is >= t (stopping at an event when `stopAtEvent`), at most maxNodes nodes. */
  growTo(t, stopAtEvent = true, maxNodes = Infinity) {
    for (let n = 0; n < maxNodes && this._nodeTime(this.nodes - 1) < t; n++) {
      if (stopAtEvent && this.event) break;
      this._grow();
    }
  }

  /** State at time t (6 numbers into out): the node at or before t, then one partial step of the same stepper. */
  stateAt(t, out = new Float64Array(6)) {
    if (t > this._nodeTime(this.nodes - 1)) this.growTo(t, false);
    const k = this._nodeIndex(t);
    this._nodeState(k, out);
    const tk = this._nodeTime(k);
    if (t !== tk) this._partial(out, tk, t);
    return out;
  }

  _kidDist(j, s, t) {
    const R = this.prov.eph.relAll(this.c, t), i = this.kids[j];
    return Math.hypot(s[0] - R[3 * i], s[1] - R[3 * i + 1], s[2] - R[3 * i + 2]) - this.kidSoi[j];
  }

  // ---- event search on the step from node k to node k+1 (the same tests as trajectory.js, on the integrated path)
  _scanStep(k) {
    const a = this._nodeState(k, new Float64Array(6)), b = this._nodeState(k + 1, new Float64Array(6));
    const ta = this._nodeTime(k), tb = this._nodeTime(k + 1);
    let best = null;
    const take = (t, type, next) => { if (!best || t < best.t) best = { t, type, next }; };
    const r = s => Math.hypot(s[0], s[1], s[2]);
    const rv = s => s[0] * s[3] + s[1] * s[4] + s[2] * s[5];
    const rAt = t => r(this.stateAt(t, _st));
    // A dip or bulge between the nodes is only searched for when the osculating conic at either node reaches within
    // `margin` of the boundary: the path leaves its osculating conic by about |a_tidal| h^2 / 2 over a step.
    const acc = this.prov.stepper.accel(this.c, b, tb);
    const margin = 10 * Math.hypot(acc[0], acc[1], acc[2]) * (tb - ta) * (tb - ta) + 1e-6 * r(b);
    const oa = osculatingApsides(this.mu, a), ob = osculatingApsides(this.mu, b);
    // atmosphere / surface: inbound crossing of Rev at the next node, or a dip below it between the nodes
    const R = this.Rev;
    if (r(b) < R) take(this._bisect(ta, tb, t => rAt(t) < R), this.evType, null);
    else if (rv(a) < 0 && rv(b) > 0 && Math.min(oa.rp, ob.rp) < R + margin) {
      const m = this._golden(ta, tb, rAt, R);
      if (m.f < R) take(this._bisect(ta, m.t, t => rAt(t) < R), this.evType, null);
    }
    // sphere of influence: outbound crossing, or a bulge past it between the nodes
    if (this.body.parent && r(a) <= this.soi) {
      const S = this.soi;
      if (r(b) > S) take(this._bisect(ta, tb, t => rAt(t) > S), 'exit', this.body.parent);
      else if (rv(a) > 0 && rv(b) < 0 && Math.max(oa.ra, ob.ra) > S - margin) {
        const m = this._golden(ta, tb, t => -rAt(t), -S);
        if (-m.f > S) take(this._bisect(ta, m.t, t => rAt(t) > S), 'exit', this.body.parent);
      }
    }
    // children: inside at the next node, or a sampled minimum of the distance at node k that dips inside
    if (this.kids.length) {
      const first = this.base * BLOCK;
      const prev = k > first - (this.base > 0 ? 1 : 0) && k > 0 ? this._nodeState(k - 1, new Float64Array(6)) : null;
      const tp = prev ? this._nodeTime(k - 1) : ta;
      let dP = 0;
      for (let j = 0; j < this.kids.length; j++) {
        if (this.armed[j]) {
          const dA = this._kidDist(j, a, ta), dB = this._kidDist(j, b, tb);
          const dist = t => this._kidDist(j, this.stateAt(t, _st), t);
          if (dB <= 0) take(this._bisect(ta, tb, t => dist(t) <= 0), 'enter', this.kidBodies[j]);
          else if (prev && dA < (dP = this._kidDist(j, prev, tp)) && dA <= dB && this._mayDip(j, prev, a, b, tp, ta, tb, dP, dA, dB)) {
            const m = this._golden(tp, tb, dist, 0);
            if (m.f <= 0) take(this._bisect(tp, m.t, t => dist(t) <= 0), 'enter', this.kidBodies[j]);
          }
        } else if (this._kidDist(j, b, tb) > 0) this.armed[j] = 1;
      }
    }
    if (best) this.event = best;
  }

  // Can the distance to child j dip below its SOI between the nodes p, a, b (distances dP, dA, dB to the SOI surface)?
  // Between two samples h apart, a distance whose rate is at most V stays above (d1 + d2 - V h) / 2. V: the largest
  // relative speed at the three nodes, with half again for safety (it changes little over a step).
  _mayDip(j, p, a, b, tp, ta, tb, dP, dA, dB) {
    const eph = this.prov.eph, i = this.kids[j], w = new Vector3();
    let V = 0;
    for (const [s, t] of [[p, tp], [a, ta], [b, tb]]) {
      eph.relVel(i, this.c, t, w);
      V = Math.max(V, Math.hypot(s[3] - w.x, s[4] - w.y, s[5] - w.z));
    }
    V *= 1.5;
    return dP + dA - V * (ta - tp) < 0 || dA + dB - V * (tb - ta) < 0;
  }

  // smallest f on [lo, hi] by golden section (stops once below `stop`); { t, f }
  _golden(lo, hi, f, stop) {
    let a = lo, b = hi;
    let c1 = b - GOLD * (b - a), c2 = a + GOLD * (b - a);
    let f1 = f(c1), f2 = f(c2);
    for (let k = 0; k < 80 && b - a > BISECT_TOL && f1 >= stop && f2 >= stop; k++) {
      if (f1 < f2) { b = c2; c2 = c1; f2 = f1; c1 = b - GOLD * (b - a); f1 = f(c1); }
      else { a = c1; c1 = c2; f1 = f2; c2 = a + GOLD * (b - a); f2 = f(c2); }
    }
    return f1 < f2 ? { t: c1, f: f1 } : { t: c2, f: f2 };
  }

  // first time in (lo, hi] at which `inside` turns true (inside(hi) true); returns the inside end of the bracket
  _bisect(lo, hi, inside) {
    for (let k = 0; k < 100 && hi - lo > BISECT_TOL; k++) {
      const mid = 0.5 * (lo + hi);
      if (mid <= lo || mid >= hi) break;
      if (inside(mid)) hi = mid; else lo = mid;
    }
    return hi;
  }

  /** Search for events up to time t (or the first event, or maxNodes more nodes). */
  scanTo(t, maxNodes = Infinity) {
    this.growTo(t, true, maxNodes);
    return this.searchedUntil;
  }

  /**
   * Every event before this time has been found. A sampled minimum at node k is only seen once node k+1 is known,
   * so the search is complete up to the node before the last searched one.
   */
  get searchedUntil() {
    if (this.event) return this.event.t;
    return this._nodeTime(Math.max(this.base * BLOCK, this.scanned - 1));
  }

  /** The next patch, in the new body's frame, starting at the event (exit or enter only). */
  successor() {
    if (this._succ) return this._succ;
    const ev = this.event;
    if (!ev || (ev.type !== 'exit' && ev.type !== 'enter')) return null;
    const s = this.stateAt(ev.t, new Float64Array(6));
    const eph = this.prov.eph, p = new Vector3(), v = new Vector3();
    let body;
    if (ev.type === 'exit') {
      body = this.body.parent;
      eph.relPos(this.c, eph.index(body), ev.t, p); eph.relVel(this.c, eph.index(body), ev.t, v);
      s[0] += p.x; s[1] += p.y; s[2] += p.z; s[3] += v.x; s[4] += v.y; s[5] += v.z;
    } else {
      body = ev.next;
      eph.relPos(eph.index(body), this.c, ev.t, p); eph.relVel(eph.index(body), this.c, ev.t, v);
      s[0] -= p.x; s[1] -= p.y; s[2] -= p.z; s[3] -= v.x; s[4] -= v.y; s[5] -= v.z;
    }
    this._succ = new RailsPath(this.prov, body, ev.t, s);
    return this._succ;
  }

  /** What restores this path exactly from a save: its start and step plan, and the latest complete checkpoint <= t. */
  anchor(t) {
    let b = Math.floor(this._nodeIndex(Math.min(t, this.lastT)) / BLOCK);
    while (b > this.base && !(this.cps[b] && this.cps[b].armed)) b--;
    const cp = this.cps[b];
    const A = a => (a ? Array.from(a) : null);
    return {
      body: this.body.id, t0: this.t0, s0: A(this.s0),
      plan: { fixed: this.fixed, H: this.H, eps: this.eps ?? null, Rev: this.Rev, evType: this.evType },
      cp: { b, t: cp.t, s: A(cp.s), prev: A(cp.prev), prevT: cp.prevT, armed: A(cp.armed) },
    };
  }

  /** A path rebuilt from anchor(): the same start and step plan, resumed at the saved checkpoint (nodes before it,
   *  except the one just before, are not available). Needs no ephemeris before the checkpoint. */
  static fromAnchor(prov, body, j) {
    const p = new RailsPath(prov, body, j.t0, Float64Array.from(j.s0), j.plan);
    const b = j.cp.b;
    const cp = { t: j.cp.t, s: Float64Array.from(j.cp.s), prev: j.cp.prev ? Float64Array.from(j.cp.prev) : null, prevT: j.cp.prevT, armed: Uint8Array.from(j.cp.armed) };
    p.cps = new Array(b).fill(null);
    p.cps[b] = cp;
    p.base = b;
    p.nodes = b * BLOCK;
    p._pushNode(cp.t, cp.s);
    p.cps[b] = cp;
    p.armed = Uint8Array.from(cp.armed);
    p.scanned = p.nodes - 1;
    p.lastT = cp.t;
    return p;
  }
}

// =============================================================================================== trajectory provider
/**
 * Rails in n-body gravity. Each rails vessel carries its current patch in `vessel._nb` (a RailsPath). World calls
 * enter() when the vessel goes onto rails; a vessel found without a path (a loaded save without its rails record,
 * or a vessel put on rails by other code) gets one from its osculating orbit at that orbit's epoch.
 */
export class NBodyTrajectory {
  constructor(ephemeris, { scheme = RAILS_SCHEME, stepsPerOrbit = STEPS_PER_ORBIT, window = 512 } = {}) {
    this.kind = 'nbody';
    this.eph = ephemeris;
    this.stepper = new Stepper(ephemeris, scheme);
    this.stepsPerOrbit = stepsPerOrbit;
    this.window = window;       // predict() searches this many steps ahead when nothing ends the patch
    this._s = new Float64Array(6);
  }

  /** Start a new path for the vessel at time t from its current state (World._enterRails). */
  enter(vessel, t) {
    const p = vessel.pos, v = vessel.vel;
    vessel._nb = new RailsPath(this, vessel.body, t, [p.x, p.y, p.z, v.x, v.y, v.z]);
    return vessel._nb;
  }

  _path(vessel) {
    const P = vessel._nb;
    if (P && P.body === vessel.body && P.prov === this) return P;
    const o = vessel.orbit;
    if (o) {
      const { r, v } = o.stateAt(o.t0);
      vessel._nb = new RailsPath(this, vessel.body, o.t0, [r.x, r.y, r.z, v.x, v.y, v.z]);
    } else {
      const p = vessel.pos, v = vessel.vel;
      vessel._nb = new RailsPath(this, vessel.body, 0, [p.x, p.y, p.z, v.x, v.y, v.z]);
    }
    return vessel._nb;
  }

  predict(vessel, t0) {
    const P = this._path(vessel);
    const k0 = P._nodeIndex(t0);
    P.growTo(Infinity, true, Math.max(0, k0 + this.window - (P.nodes - 1)));
    // make sure the search reaches past t0 by at least two steps
    while (!P.event && P.searchedUntil <= t0) P._grow();
    const ev = P.event;
    if (ev) return { tEnd: ev.t, endType: ev.type, nextBody: ev.next, validUntil: Infinity };
    return { tEnd: Infinity, endType: null, nextBody: null, validUntil: P.searchedUntil };
  }

  stateAt(vessel, t, pos, vel) {
    const P = this._path(vessel);
    const s = P.stateAt(t, this._s);
    if (t > P.lastT) P.lastT = t;
    pos.set(s[0], s[1], s[2]);
    vel.set(s[3], s[4], s[5]);
    // A5: on rails, vessel.orbit is the osculating orbit of the last state handed out
    if (pos === vessel.pos) vessel.orbit = Orbit.fromState(pos, vel, vessel.body.gm, t);
  }

  crossing(vessel, p) {
    const P = this._path(vessel);
    if (!P.event || P.event.t !== p.tEnd) P.scanTo(p.tEnd);
    const S = P.successor();
    if (!S) throw new Error(`NBodyTrajectory.crossing: no boundary crossing at ${p.tEnd}`);
    vessel._nb = S;
    const pos = new Vector3(S.s0[0], S.s0[1], S.s0[2]), vel = new Vector3(S.s0[3], S.s0[4], S.s0[5]);
    return { body: S.body, pos, vel, orbit: Orbit.fromState(pos, vel, S.body.gm, S.t0) };
  }

  /**
   * The vessel's predicted path from the same cached integration the rails use: [{ t, body, pos, vel }] from t0 to
   * t1 (or the first atmosphere entry or impact), across sphere-of-influence changes, at most maxPoints points
   * (node states thinned evenly; the first and last points and both sides of every crossing are always kept).
   */
  path(vessel, t0, t1, maxPoints = 4000) {
    return collectPath(this._path(vessel), t0, t1, maxPoints);
  }

  /**
   * What World.toJSON stores (as `nbody`): each rails vessel's path (start, step plan, latest checkpoint), and the
   * ephemeris checkpoint at or before the earliest time those need, so a load resumes every path on the same bits
   * without integrating the system from t = 0.
   */
  saveWorld(world) {
    const rails = {};
    let tMin = world.ut;
    for (const v of world.vessels) {
      if (v.dead || !v.onRails) continue;
      const P = v._nb;
      if (!P || P.body !== v.body || P.prov !== this) continue;
      const a = P.anchor(world.ut);
      rails[v.id] = a;
      tMin = Math.min(tMin, a.cp.t);
    }
    return { rails, ephemeris: this.eph.checkpointFor(tMin) };
  }

  /** Restore what saveWorld() stored (World.fromJSON, after the vessels are made). */
  loadWorld(world, j) {
    if (!j) return;
    if (j.ephemeris) this.eph.addCheckpoint(j.ephemeris);
    for (const v of world.vessels) {
      const a = j.rails && j.rails[v.id];
      if (v.onRails && a && a.body === v.body.id) v._nb = RailsPath.fromAnchor(this, v.body, a);
    }
  }
}

function collectPath(P, t0, t1, maxPoints) {
  const segs = [];
  for (let guard = 0; guard < 64 && P; guard++) {
    const a = Math.max(t0, P.t0);
    P.scanTo(t1);
    const ev = P.event;
    const end = ev && ev.t < t1 ? ev.t : t1;
    const pts = [];
    const add = (t, s) => pts.push({ t, body: P.body, pos: new Vector3(s[0], s[1], s[2]), vel: new Vector3(s[3], s[4], s[5]) });
    const s = new Float64Array(6);
    add(a, P.stateAt(a, s));
    for (let k = P._nodeIndex(a) + 1; k < P.nodes; k++) {
      const tk = P._nodeTime(k);
      if (tk >= end) break;
      add(tk, P._nodeState(k, s));
    }
    if (end > a) add(end, P.stateAt(end, s));
    segs.push(pts);
    if (!ev || ev.t >= t1 || (ev.type !== 'exit' && ev.type !== 'enter')) break;
    P = P.successor();
    t0 = ev.t;
  }
  return thin(segs, maxPoints);
}

// at most maxPoints points, shared between the segments by length; each segment keeps its first and last point
function thin(segs, maxPoints) {
  let total = 0;
  for (const s of segs) total += s.length;
  const out = [];
  if (total <= maxPoints) { for (const s of segs) for (const p of s) out.push(p); return out; }
  for (const s of segs) {
    const m = Math.min(s.length, Math.max(2, Math.floor(maxPoints * s.length / total)));
    if (m === s.length) { for (const p of s) out.push(p); continue; }
    for (let i = 0; i < m; i++) out.push(s[Math.round(i * (s.length - 1) / (m - 1))]);
  }
  return out;
}

// =============================================================================================== stand-alone propagation
/**
 * Numeric propagation of a test particle that starts at (pos, vel) in `body`'s frame at t0, with the rails stepper
 * (a path started at the same time and state as a rails vessel's is the same path), crossing spheres of influence,
 * until t1, an atmosphere entry or impact, or opts.stopAt(state) (tested at each step node and at each frame change;
 * the result is that node, not refined). Returns
 *   { t, body, pos, vel, endType: null | 'atmo' | 'impact' | 'stop', samples: [{ t, body, pos, vel }] }
 * `samples`: node states (and both sides of every frame change), thinned evenly to at most opts.samples (0: none),
 * the start and the end always kept. Uses the system's n-body providers (made on first use in conic mode).
 */
export function propagate(body, pos, vel, t0, t1, { samples = 0, stopAt = null } = {}) {
  if (!(t1 >= t0)) throw new Error('propagate: needs t1 >= t0');
  const prov = providersFor(body.system).trajectory;
  let P = new RailsPath(prov, body, t0, [pos.x, pos.y, pos.z, vel.x, vel.y, vel.z]);
  let S = [], stride = 1, cnt = 0;
  const pt = (t, b, s) => ({ t, body: b, pos: new Vector3(s[0], s[1], s[2]), vel: new Vector3(s[3], s[4], s[5]) });
  const sample = (t, b, s) => {
    if (!samples || cnt++ % stride) return;
    S.push(pt(t, b, s));
    if (S.length >= 2 * samples) {               // keep every other one, and sample half as often from now on
      S = S.filter((x, i) => i % 2 === 0);
      stride *= 2;
    }
  };
  const finish = (t, b, s, endType) => {
    const last = pt(t, b, s);
    let out = S;
    if (samples) {
      if (!S.length || S[S.length - 1].t !== t || S[S.length - 1].body !== b) out = S.concat([last]);
      if (out.length > samples) {
        const keep = [];
        for (let i = 0; i < samples; i++) keep.push(out[Math.round(i * (out.length - 1) / Math.max(1, samples - 1))]);
        out = keep;
      }
    }
    return { t, body: b, pos: last.pos, vel: last.vel, endType, samples: out };
  };
  const st = new Float64Array(6);
  const stop = (t, b, s) => stopAt && stopAt(pt(t, b, s));
  sample(t0, P.body, P.s0);
  if (stop(t0, P.body, P.s0)) return finish(t0, P.body, P.s0, 'stop');
  for (let crossings = 0; ;) {
    const ev = P.event;
    if (ev && ev.t <= t1) {
      // an event is only found once the node after it is known, so it lies within the computed path
      const s = P.stateAt(ev.t, st);
      if (ev.type !== 'exit' && ev.type !== 'enter') return finish(ev.t, P.body, s, ev.type);
      if (++crossings > 10000) throw new Error('propagate: too many frame changes');
      sample(ev.t, P.body, s);
      P = P.successor();
      sample(P.t0, P.body, P.s0);
      if (stop(P.t0, P.body, P.s0)) return finish(P.t0, P.body, P.s0, 'stop');
      continue;
    }
    if (P._nodeTime(P.nodes - 1) >= t1) return finish(t1, P.body, P.stateAt(t1, st), null);
    P._grow();
    const k = P.nodes - 1, t = P._nodeTime(k);
    P.lastT = t;
    if ((P.event && P.event.t <= t1) || t >= t1) continue;
    const s = P._nodeState(k, st);
    sample(t, P.body, s);
    if (stop(t, P.body, s)) return finish(t, P.body, s, 'stop');
  }
}

// =============================================================================================== gravity mode
/** The n-body providers of a system (made on first use, then kept). */
export function providersFor(system, opts = {}) {
  if (!system._nbody) {
    const ephemeris = new NBodyEphemeris(system, opts.ephemeris);
    const gravity = new NBodyGravity(ephemeris);
    const trajectory = new NBodyTrajectory(ephemeris, opts.trajectory);
    system._nbody = { ephemeris, gravity, trajectory };
  }
  return system._nbody;
}

/** 'conic' or 'nbody'. */
export function gravityMode(system) {
  return system && system.gravityMode === 'nbody' ? 'nbody' : 'conic';
}

/**
 * Switch a system between patched conics ('conic', the providers it was built with) and n-body ('nbody'). Swaps
 * system.ephemeris, system.gravity and every Body's ephemeris, sets system.trajectory (read by new World()), and,
 * given a world, world.trajectory (its rails vessels then go on from their current states: a new path, or a conic). In n-body mode
 * tidally locked and synchronously turning bodies turn with their C1 period, so they keep their faces as they do
 * under conics. Returns the mode.
 */
export function setGravityMode(system, mode, { world = null } = {}) {
  if (mode !== 'conic' && mode !== 'nbody') throw new Error(`setGravityMode: unknown mode '${mode}' (use 'conic' or 'nbody')`);
  const was = gravityMode(system);
  if (mode === 'nbody' && was !== 'nbody') {
    const nb = providersFor(system);
    system._conic = { ephemeris: system.ephemeris, gravity: system.gravity, bodyEph: system.bodies.map(b => b.ephemeris), rot: system.bodies.map(b => [b.rotPeriod, b._w]) };
    const c1 = new Map((nb.ephemeris.periods || []).map(p => [p.id, p.c1Period]));
    for (const b of system.bodies) {
      b.ephemeris = nb.ephemeris;
      if (b.tidal && c1.has(b.id)) { b.rotPeriod = c1.get(b.id); b._w = TAU / b.rotPeriod; continue; }
      for (const ch of b.children) {
        if (ch.orbit && b.rotPeriod === ch.orbit.period && c1.has(ch.id)) { b.rotPeriod = c1.get(ch.id); b._w = TAU / b.rotPeriod; break; }
      }
    }
    system.ephemeris = nb.ephemeris;
    system.gravity = nb.gravity;
    system.trajectory = nb.trajectory;
    system.gravityMode = 'nbody';
  } else if (mode === 'conic' && was !== 'conic') {
    const c = system._conic || { ephemeris: CONIC_EPHEMERIS, gravity: CENTRAL_GRAVITY };
    system.ephemeris = c.ephemeris;
    system.gravity = c.gravity;
    system.bodies.forEach((b, i) => {
      b.ephemeris = c.bodyEph ? c.bodyEph[i] : c.ephemeris;
      if (c.rot) { b.rotPeriod = c.rot[i][0]; b._w = c.rot[i][1]; }
    });
    delete system.trajectory;
    delete system.gravityMode;
    system._conic = null;
  }
  if (world) {
    const want = mode === 'nbody' ? system._nbody.trajectory : (world.trajectory && world.trajectory.kind === 'nbody' ? CONIC_TRAJECTORY : world.trajectory);
    if (world.trajectory !== want) {
      // rails vessels go on from where they are now (their pos and vel are current to world.ut)
      world.trajectory = want;
      for (const v of world.vessels || []) {
        v._patch = null; v._nb = null;
        if (!v.onRails || v.dead) continue;
        v.orbit = Orbit.fromState(v.pos, v.vel, v.body.gm, world.ut);
        if (want.enter) want.enter(v, world.ut);
      }
    }
  }
  return mode;
}
