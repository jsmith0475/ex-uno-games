// The Noah Protocol: numerical propagation of a fleet ship's orbit (Node tool code; NOT bundled into a page).
//
// Used by tools/make_nbody_table.mjs (which writes core/nbody_table.js) and by tests/verify/nbody.test.js.
//
// MODEL. A test particle in geocentric coordinates, mean equator and equinox of date (fixed at 2097-04-21, the
// middle of the game; precession over the 220-day run is 0.03 deg and is ignored):
//   Earth point mass + Earth J2 (zonal, axis = mean pole of date), the stub's constants (core/rendezvous.js EARTH);
//   the Moon and the Sun as third bodies (direct minus indirect term), at positions read from an n-body bake of
//   the real Solar System (solar/: engine NBody, 11 bodies) started from JPL Horizons DE441 states at
//   2097-01-01 00:00 TDB. Not modelled: drag, solar pressure, J3 and higher, tides, nutation, relativity, the
//   Interloper (about 20 AU away in 2097: its tidal pull on low orbit is ~2e-7 of the Moon's, see WAITS_ON_ENGINE.md).
//   Time: game minutes are UTC; TDB = UTC + 69.184 s is assumed (TT-UTC today; its 2097 value is unknown, and a
//   minute either way changes nothing here because only the slow Moon/Sun positions depend on it).
// INTEGRATOR. Classical RK4, fixed step h = (nodal period)/N (N = 800 by default, h ~ 7-8 s). Checked by step
//   halving and by energy conservation in the J2-only case (tests/verify/nbody.test.js).
// MEAN ELEMENTS. Mean = average of the osculating elements over one nodal period (trapezoid over exactly N steps,
//   which removes the twice-per-orbit J2 terms exactly). The ship's initial state is found by fixed-point iteration
//   (J2 only) so that its one-orbit averages of node, inclination, argument of latitude and eccentricity vector equal
//   the game's mean orbit { incDeg, raanDeg, argLatDeg, e = 0 }, and its along-track rate equals the stub's
//   analytic rate for altKm: "altKm" is a mean altitude, as in the stub. That puts the orbit-averaged osculating a
//   within 4-81 m of R + altKm, the size Brouwer's second-order theory predicts (tests/verify/nbody.test.js).
// OUTPUT. delta(t) = mean element minus the stub's analytic secular-J2 element, for node, inclination and argument
//   of latitude, sampled every stepMin minutes.
import { EARTH } from '../core/rendezvous.js';
import { horizonsState, BODY_IDS, GM, PARENT } from '../../../solar/js/system.js';
import { bakeSolar } from '../../../solar/js/bake.js';
import { NBody } from '../../../engine/js/core/nbody/integrator.js';
import { GAME_END } from '../core/time.js';

const D2R = Math.PI / 180, TAU = 2 * Math.PI;
const wrapPi = a => a - TAU * Math.round(a / TAU);
export const TT_MINUS_UTC = 69.184;                    // s, assumed for 2097
export const HZ_ROW_2097 = 7, HZ_ROW_AUG = 8;          // HORIZONS rows: 2097-01-01 and 2097-08-10 (TDB)
export const MID_JD = 2487082.5;                       // 2097-04-21, the date the precession matrix is taken at

// ------------------------------------------------------------------ frames
// Ecliptic J2000 (Horizons) -> mean equator of J2000 -> mean equator and equinox of MID_JD (IAU 1976 precession).
function precessionMatrix(jd) {
  const T = (jd - 2451545.0) / 36525, as = D2R / 3600;
  const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T ** 3) * as;
  const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T ** 3) * as;
  const th = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T ** 3) * as;
  const cz = Math.cos(zeta), sz = Math.sin(zeta), cZ = Math.cos(z), sZ = Math.sin(z), ct = Math.cos(th), st = Math.sin(th);
  return [
    [cZ * ct * cz - sZ * sz, -cZ * ct * sz - sZ * cz, -cZ * st],
    [sZ * ct * cz + cZ * sz, -sZ * ct * sz + cZ * cz, -sZ * st],
    [st * cz, -st * sz, ct],
  ];
}
const EPS0 = 84381.448 / 3600 * D2R;                   // obliquity of J2000
export const ECL_TO_DATE = (() => {
  const P = precessionMatrix(MID_JD), c = Math.cos(EPS0), s = Math.sin(EPS0);
  const E = [[1, 0, 0], [0, c, -s], [0, s, c]];          // ecliptic -> equatorial (J2000)
  return P.map(row => [0, 1, 2].map(j => row[0] * E[0][j] + row[1] * E[1][j] + row[2] * E[2][j]));
})();
const rot = (M, x, y, z) => [M[0][0] * x + M[0][1] * y + M[0][2] * z, M[1][0] * x + M[1][1] * y + M[1][2] * z, M[2][0] * x + M[2][1] * y + M[2][2] * z];

// ------------------------------------------------------------------ the Moon and the Sun
/**
 * Bake the real Solar System from the Horizons 2097-01-01 states and sample the geocentric Moon and Sun every
 * sampleS seconds (positions and velocities, frame of date). Returns { at(tMin) -> sets moon/sun arrays, check }.
 */
export function thirdBodies({ days = 228, sampleS = 3600 } = {}) {
  const n = BODY_IDS.length;
  const gms = Float64Array.from(BODY_IDS, id => GM[id]);
  const parents = Int32Array.from(BODY_IDS, id => (PARENT[id] ? BODY_IDS.indexOf(PARENT[id]) : -1));
  const raw = new Float64Array(6 * n);
  BODY_IDS.forEach((id, i) => raw.set(horizonsState(id, HZ_ROW_2097, 'ecliptic'), 6 * i));
  const sys = { ids: BODY_IDS.slice(), parents, gms, state: NBody.toBarycentric(gms, raw), t: 0, frame: 'ecliptic' };
  const t0w = Date.now();
  const tab = bakeSolar(sys, { t0: 0, t1: days * 86400, h: 300, sampleDt: sampleS });
  const count = Math.floor(days * 86400 / sampleS) + 1;
  const pick = id => {
    const p = new Float64Array(count * 3), v = new Float64Array(count * 3);
    for (let k = 0; k < count; k++) {
      const t = k * sampleS;
      const r = tab.globalPosAt(id, t), e = tab.globalPosAt('earth', t);
      const w = tab.globalVelAt(id, t), ev = tab.globalVelAt('earth', t);
      const pr = [r[0] - e[0], r[1] - e[1], r[2] - e[2]], pv = [w[0] - ev[0], w[1] - ev[1], w[2] - ev[2]];
      p.set(rot(ECL_TO_DATE, pr[0], pr[1], pr[2]), 3 * k); v.set(rot(ECL_TO_DATE, pv[0], pv[1], pv[2]), 3 * k);
    }
    return { p, v };
  };
  const moon = pick('moon'), sun = pick('sun');
  // Check: the bake against Horizons at 2097-08-10 00:00 TDB (220 days on).
  const tAug = (2487195.5 - 2486974.5) * 86400, hz = id => horizonsState(id, HZ_ROW_AUG, 'ecliptic');
  const mE = hz('moon'), eE = hz('earth'), sE = hz('sun');
  const mB0 = tab.globalPosAt('moon', tAug), sB = tab.globalPosAt('sun', tAug), eB = tab.globalPosAt('earth', tAug);
  const mB = [mB0[0] - eB[0], mB0[1] - eB[1], mB0[2] - eB[2]];
  const moonErrKm = Math.hypot(mB[0] - (mE[0] - eE[0]), mB[1] - (mE[1] - eE[1]), mB[2] - (mE[2] - eE[2])) / 1000;
  const sunErrKm = Math.hypot(sB[0] - eB[0] - (sE[0] - eE[0]), sB[1] - eB[1] - (sE[1] - eE[1]), sB[2] - eB[2] - (sE[2] - eE[2])) / 1000;
  return { gmMoon: GM.moon, gmSun: GM.sun, sampleS, count, moon, sun, check: { moonErrKm, sunErrKm, bakeMs: Date.now() - t0w } };
}

// cubic Hermite of a sampled body at TDB seconds t -> out[0..2]
function hermite(B, sampleS, count, t, out) {
  let k = Math.floor(t / sampleS);
  if (k < 0) k = 0; if (k > count - 2) k = count - 2;
  const s = t / sampleS - k, s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  const P = B.p, V = B.v, a = 3 * k, b = 3 * k + 3;
  for (let q = 0; q < 3; q++) out[q] = h00 * P[a + q] + h10 * sampleS * V[a + q] + h01 * P[b + q] + h11 * sampleS * V[b + q];
  return out;
}

// ------------------------------------------------------------------ forces and integrator
/**
 * A propagator: { step(state, tMin, h) } advancing [x,y,z,vx,vy,vz] (m, m/s) by h seconds with RK4, from game
 * minute tMin. tb = thirdBodies() result or null; moon/sun switches.
 */
export function makePropagator({ tb = null, moon = true, sun = true, j2 = true, j2Scale = 1 } = {}) {
  const mu = EARTH.mu, kJ2 = j2 ? 1.5 * EARTH.J2 * j2Scale * mu * EARTH.R * EARTH.R : 0;
  const rm = [0, 0, 0], rs = [0, 0, 0];
  const useM = !!(tb && moon), useS = !!(tb && sun);
  const third = (x, y, z, P, gm, a) => {
    const dx = P[0] - x, dy = P[1] - y, dz = P[2] - z;
    const d2 = dx * dx + dy * dy + dz * dz, p2 = P[0] * P[0] + P[1] * P[1] + P[2] * P[2];
    const d3 = d2 * Math.sqrt(d2), p3 = p2 * Math.sqrt(p2);
    a[0] += gm * (dx / d3 - P[0] / p3); a[1] += gm * (dy / d3 - P[1] / p3); a[2] += gm * (dz / d3 - P[2] / p3);
  };
  const acc = (x, y, z, tMin, a) => {
    const r2 = x * x + y * y + z * z, r = Math.sqrt(r2), r3 = r2 * r;
    a[0] = -mu * x / r3; a[1] = -mu * y / r3; a[2] = -mu * z / r3;
    if (kJ2) {
      const k = kJ2 / (r2 * r3), z2 = 5 * z * z / r2;
      a[0] += k * x * (z2 - 1); a[1] += k * y * (z2 - 1); a[2] += k * z * (z2 - 3);
    }
    if (useM || useS) {
      const tS = tMin * 60 + TT_MINUS_UTC;
      if (useM) third(x, y, z, hermite(tb.moon, tb.sampleS, tb.count, tS, rm), tb.gmMoon, a);
      if (useS) third(x, y, z, hermite(tb.sun, tb.sampleS, tb.count, tS, rs), tb.gmSun, a);
    }
    return a;
  };
  const a1 = [0, 0, 0], a2 = [0, 0, 0], a3 = [0, 0, 0], a4 = [0, 0, 0];
  return {
    acc,
    /** Specific energy for the J2-only (time-independent) field: v^2/2 - mu/r - U_J2. */
    energy(s) {
      const [x, y, z, vx, vy, vz] = s, r2 = x * x + y * y + z * z, r = Math.sqrt(r2);
      const uJ2 = kJ2 ? (kJ2 / 3) / (r2 * r) * (3 * z * z / r2 - 1) : 0;   // + mu J2 R^2/(2 r^3) (3 sin^2(lat) - 1)
      return 0.5 * (vx * vx + vy * vy + vz * vz) - mu / r + uJ2;
    },
    step(s, tMin, h) {
      const hm = h / 60, [x, y, z, vx, vy, vz] = s;
      acc(x, y, z, tMin, a1);
      const x2 = x + vx * h / 2, y2 = y + vy * h / 2, z2 = z + vz * h / 2;
      const u2 = vx + a1[0] * h / 2, v2 = vy + a1[1] * h / 2, w2 = vz + a1[2] * h / 2;
      acc(x2, y2, z2, tMin + hm / 2, a2);
      const x3 = x + u2 * h / 2, y3 = y + v2 * h / 2, z3 = z + w2 * h / 2;
      const u3 = vx + a2[0] * h / 2, v3 = vy + a2[1] * h / 2, w3 = vz + a2[2] * h / 2;
      acc(x3, y3, z3, tMin + hm / 2, a3);
      const x4 = x + u3 * h, y4 = y + v3 * h, z4 = z + w3 * h;
      const u4 = vx + a3[0] * h, v4 = vy + a3[1] * h, w4 = vz + a3[2] * h;
      acc(x4, y4, z4, tMin + hm, a4);
      s[0] = x + h / 6 * (vx + 2 * u2 + 2 * u3 + u4);
      s[1] = y + h / 6 * (vy + 2 * v2 + 2 * v3 + v4);
      s[2] = z + h / 6 * (vz + 2 * w2 + 2 * w3 + w4);
      s[3] = vx + h / 6 * (a1[0] + 2 * a2[0] + 2 * a3[0] + a4[0]);
      s[4] = vy + h / 6 * (a1[1] + 2 * a2[1] + 2 * a3[1] + a4[1]);
      s[5] = vz + h / 6 * (a1[2] + 2 * a2[2] + 2 * a3[2] + a4[2]);
      return s;
    },
  };
}

// ------------------------------------------------------------------ elements
/** Osculating near-circular elements: { a, ex, ey, inc, raan, u } (m, rad); ex, ey = e along node / 90 deg on. */
export function oscElements(s) {
  const mu = EARTH.mu, [x, y, z, vx, vy, vz] = s;
  const hx = y * vz - z * vy, hy = z * vx - x * vz, hz = x * vy - y * vx, h = Math.hypot(hx, hy, hz);
  const r = Math.hypot(x, y, z), v2 = vx * vx + vy * vy + vz * vz, rv = x * vx + y * vy + z * vz;
  const inc = Math.acos(hz / h), raan = Math.atan2(hx, -hy);
  const nx = Math.cos(raan), ny = Math.sin(raan);                       // node
  const mx = (hy * 0 - hz * ny) / h, my = (hz * nx - hx * 0) / h, mz = (hx * ny - hy * nx) / h;  // h^ x n^
  const u = Math.atan2(x * mx + y * my + z * mz, x * nx + y * ny);
  const c1 = (v2 - mu / r) / mu, c2 = rv / mu;
  const ex3 = [c1 * x - c2 * vx, c1 * y - c2 * vy, c1 * z - c2 * vz];
  return { a: 1 / (2 / r - v2 / mu), ex: ex3[0] * nx + ex3[1] * ny, ey: ex3[0] * mx + ex3[1] * my + ex3[2] * mz, inc, raan, u };
}
/** State from near-circular elements (inverse of oscElements). */
export function stateFromElements({ a, ex, ey, inc, raan, u }) {
  const mu = EARTH.mu, e = Math.hypot(ex, ey), w = e > 0 ? Math.atan2(ey, ex) : 0, f = u - w;
  const p = a * (1 - e * e), r = p / (1 + e * Math.cos(f)), sq = Math.sqrt(mu / p);
  const vr = sq * e * Math.sin(f), vt = sq * (1 + e * Math.cos(f));
  const cO = Math.cos(raan), sO = Math.sin(raan), cu = Math.cos(u), su = Math.sin(u), ci = Math.cos(inc), si = Math.sin(inc);
  const R = [cO * cu - sO * su * ci, sO * cu + cO * su * ci, su * si];
  const T = [-cO * su - sO * cu * ci, -sO * su + cO * cu * ci, cu * si];
  return [r * R[0], r * R[1], r * R[2], vr * R[0] + vt * T[0], vr * R[1] + vt * T[1], vr * R[2] + vt * T[2]];
}

/** The analytic secular-J2 rates the stub uses (rad/min), written out again here: node, argument of latitude. */
export function secular(orbit, j2Scale = 1) {
  const a = EARTH.R + orbit.altKm * 1000, n = Math.sqrt(EARTH.mu / a ** 3) * 60;
  const k = 0.75 * EARTH.J2 * j2Scale * (EARTH.R / a) ** 2, c = Math.cos(orbit.incDeg * D2R);
  return { raanDot: -2 * k * n * c, uDot: n * (1 + k * (3 * c * c - 1)) + k * n * (5 * c * c - 1) };
}

// ------------------------------------------------------------------ propagate one orbit
const ELS = ['a', 'ex', 'ey', 'inc', 'raan', 'u'];
/**
 * Propagate a mean orbit and return the sampled deltas against the analytic secular-J2 elements.
 * @param orbit { incDeg, raanDeg, altKm, argLatDeg } at game minute t0Min (= epochMin)
 * @param opts  { tb, moon, sun, toMin, stepMin, N (steps per nodal period), sub (steps between element reads),
 *                iters, track(tMin, state, osc), j2Scale (tests only) }
 * @returns { t: [min], dRaan, dInc, dU, dA (rad, rad, rad, m) arrays, h, energy: {rel drift}, final state, init }
 */
export function propagateOrbit(orbit, { tb = null, moon = true, sun = true, t0Min = orbit.epochMin || 0, toMin = GAME_END + 4 * 1440,
  stepMin = 360, N = 800, sub = 4, iters = 4, track = null, j2Scale = 1 } = {}) {
  const sec = secular(orbit, j2Scale), P = TAU / sec.uDot * 60, h = P / N, hm = h / 60;   // nodal period (s), step (s)
  const target = { a: EARTH.R + orbit.altKm * 1000, ex: 0, ey: 0, inc: orbit.incDeg * D2R, raan: orbit.raanDeg * D2R, u: orbit.argLatDeg * D2R };
  const an = (el, tMin) => el === 'raan' ? target.raan + sec.raanDot * (tMin - t0Min) : el === 'u' ? target.u + sec.uDot * (tMin - t0Min) : target[el];
  const delta = (o, el, tMin) => (el === 'raan' || el === 'u') ? wrapPi(o[el] - an(el, tMin)) : o[el] - target[el];
  // 1. initial osculating state. Mean node, inclination, argument of latitude and eccentricity vector = the
  //    one-orbit averages over [0, P] (J2 only); mean altitude = the altitude whose analytic secular-J2 along-track
  //    rate the ship actually flies (rate between the averages over [0, P] and [P, 2P]). This is the stub's own
  //    convention: its altKm is a mean (Brouwer/Kozai) altitude, about J2 R^2/a = 5-6.5 km above the orbit-averaged
  //    osculating Keplerian a (exactly that at i = 0; checked in tests/verify/nbody.test.js).
  const j2only = makePropagator({ tb: null, j2: true, j2Scale });
  const osc = { ...target };
  let initResid = null;
  for (let it = 0; it < iters; it++) {
    const s = stateFromElements(osc), sums = [0, 1].map(() => Object.fromEntries(ELS.map(k => [k, 0])));
    for (let j = 0; j <= 2 * N; j++) {
      const o = oscElements(s);
      for (let w = 0; w < 2; w++) {
        const jj = j - w * N;
        if (jj < 0 || jj > N) continue;
        const wt = (jj === 0 || jj === N) ? 0.5 / N : 1 / N;
        for (const k of ELS) sums[w][k] += wt * delta(o, k, t0Min + j * hm);
      }
      if (j < 2 * N) j2only.step(s, t0Min + j * hm, h);
    }
    const rateErr = (sums[1].u - sums[0].u) / (P / 60);              // rad/min, flown minus analytic
    initResid = { ...sums[0], uRate: rateErr };
    for (const k of ['ex', 'ey', 'inc', 'raan']) osc[k] -= sums[0][k];
    osc.u -= sums[0].u - rateErr * (P / 120);                       // the [0, P] average sits at P/2
    osc.a *= 1 + rateErr / (1.5 * sec.uDot);                         // u-rate ~ a^-1.5
  }
  // 2. the run, averaging delta over a centred window of exactly one nodal period (N steps, elements read every
  //    `sub` steps: M = N / sub points, trapezoid, exact for the 2u terms and any harmonic below M)
  const prop = makePropagator({ tb, moon, sun, j2: true, j2Scale });
  const s = stateFromElements(osc), E0 = prop.energy(s), M = N / sub, hs = hm * sub;
  const ring = ELS.map(() => new Float64Array(M + 1));
  const out = { t: [t0Min], dRaan: [0], dInc: [0], dU: [0], dA: [0] };
  let unwrapU = 0, prevU = 0, next = t0Min + stepMin, maxE = 0;
  const total = Math.ceil((toMin - t0Min) / hs) + M;
  for (let m = 0; m <= total; m++) {
    const tMin = t0Min + m * hs, o = oscElements(s);
    let du = delta(o, 'u', tMin);
    if (m > 0) { while (du + unwrapU - prevU > Math.PI) unwrapU -= TAU; while (du + unwrapU - prevU < -Math.PI) unwrapU += TAU; }
    du += unwrapU; prevU = du;
    const vals = [delta(o, 'a', tMin), 0, 0, delta(o, 'inc', tMin), delta(o, 'raan', tMin), du];
    for (let q = 0; q < ELS.length; q++) ring[q][m % (M + 1)] = vals[q];
    if (track) track(tMin, s, o);
    if (!tb) maxE = Math.max(maxE, Math.abs(prop.energy(s) / E0 - 1));
    if (m >= M && tMin - P / 120 >= next - hs / 2) {        // window [tMin - P, tMin] is centred on `next`
      const e1 = m % (M + 1), e2 = (m + 1) % (M + 1);
      const avg = q => { let acc = 0; for (let i = 0; i <= M; i++) acc += ring[q][i] * ((i === e1 || i === e2) ? 0.5 : 1); return acc / M; };
      out.t.push(next); out.dA.push(avg(0)); out.dInc.push(avg(3)); out.dRaan.push(avg(4)); out.dU.push(avg(5));
      next += stepMin;
      if (next > toMin) break;
    }
    if (m < total) for (let k = 0; k < sub; k++) prop.step(s, tMin + k * hm, h);
  }
  return { ...out, h, P, N, energyDrift: maxE, initResid, oscA0: osc.a, state: s };
}
