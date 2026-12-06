// What the FICTION Interloper does to the real system: the 12-body model (real 11 + Interloper) against the real
// 11-body model, over the game span. Pure module (no DOM, no node:*).
//
// FICTION. The Interloper is an invented demo default (see interloper.js); these are measured consequences of that
// default, not predictions about anything real.
//
// Both models are run side by side on the same step grid (engine NBody, yoshida6, h = 300 s unless told otherwise)
// from the same Horizons epoch states, sampled every `sampleDt` (1 day by default). The two models live in
// different barycentric frames (the 12-body one is shifted by the Interloper's momentum), so every measure below is
// a RELATIVE quantity (heliocentric, geocentric), which the frame shift does not touch.
//
// Measures, per sample:
//   earthDr        |(E - S)_12 - (E - S)_11|: Earth's heliocentric position difference, m
//   embA, embE     osculating heliocentric a (m) and e of the Earth-Moon barycentre (mu = GM_S + GM_E + GM_M), both
//                  models. The barycentre, not Earth's centre, so the monthly wobble is not read as orbit change.
//   sunDist        |E - S| (Earth's centre), both models; insolation ratio (d11 / d12)^2 - 1
//   moonA, moonE, moonI  Moon's osculating geocentric a, e, i (to the ecliptic) with mu = GM_E + GM_M, both models
//   moonDr         |(M - E)_12 - (M - E)_11|, m
//   lagrange       L1, L2, L4, L5 of the Earth-Moon pair, geocentric, position difference between models, m.
//                  Approximation: the instantaneous circular restricted three-body geometry. With R = |M - E|,
//                  x = (M - E)/R and y = n x x (n = orbit normal from r x v): L1 = M - g1 R x, L2 = M + g2 R x with
//                  g1, g2 the roots of the CR3BP collinear quintics for mu = GM_M/(GM_E + GM_M); L4/L5 = E +
//                  R (cos 60 x +/- sin 60 y). The Sun is ignored in placing them (it moves the real quasi-equilibria by
//                  far more than this approximation's error, in both models alike).
//   moonPhase      geocentric ecliptic longitude of the Moon minus that of the Sun (elongation, the phase), both
//                  models; the difference is unwrapped day to day (it can pass half a lunation) and expressed as a
//                  time offset at the real mean synodic rate (360 deg / 29.530589 d). Positive: the Interloper
//                  model's phase is ahead (that model reaches a given phase earlier).
//   particles      massless test orbits about Earth (default: GEO, r = 42,164 km, and a 100,000 km circular orbit,
//                  both in Earth's equatorial plane, obliquity 23.439281 deg, started at the vernal-equinox
//                  direction with v = sqrt(GM_E / r)): position difference and along-track timing offset (angle
//                  between the two models' positions / the reference orbit's instantaneous angular rate; positive =
//                  the Interloper model is ahead).
import { NBody } from '../../../../engine/js/core/nbody/integrator.js';
import { EPOCH_JD_TDB, END_JD_TDB, DAY, dateToT, tToDate } from '../../../../solar/js/constants.js';
import { realSystem } from '../../../../solar/js/system.js';
import { DEFAULT_INTERLOPER, interloperSystem, interloperConditions, FICTION_LABEL } from './interloper.js';

export const OBLIQUITY_DEG = 23.439281;          // J2000 mean obliquity (IAU 1976: 84381.448")
export const SYNODIC_MONTH_D = 29.530589;
export const DEFAULT_PARTICLES = Object.freeze([
  Object.freeze({ name: 'GEO', r: 42164e3 }),
  Object.freeze({ name: 'HEO 100,000 km', r: 100000e3 }),
]);

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = a => Math.hypot(a[0], a[1], a[2]);
const scale3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Osculating a, e, i (rad, to the reference XY plane) from relative r, v and mu. */
export function osculating(r, v, mu) {
  const rr = norm3(r), v2 = dot3(v, v);
  const a = 1 / (2 / rr - v2 / mu);
  const h = cross3(r, v);
  const ev = sub3(scale3(cross3(v, h), 1 / mu), scale3(r, 1 / rr));
  return { a, e: norm3(ev), i: Math.acos(h[2] / norm3(h)) };
}

/** Collinear CR3BP distances (in units of the separation) from the smaller body: { g1 (L1, toward the larger), g2 }. */
export function collinearGammas(mu) {
  const solve = (f, df) => { let g = Math.cbrt(mu / 3); for (let k = 0; k < 50; k++) g -= f(g) / df(g); return g; };
  const g1 = solve(g => g ** 5 - (3 - mu) * g ** 4 + (3 - 2 * mu) * g ** 3 - mu * g * g + 2 * mu * g - mu,
    g => 5 * g ** 4 - 4 * (3 - mu) * g ** 3 + 3 * (3 - 2 * mu) * g * g - 2 * mu * g + 2 * mu);
  const g2 = solve(g => g ** 5 + (3 - mu) * g ** 4 + (3 - 2 * mu) * g ** 3 - mu * g * g - 2 * mu * g - mu,
    g => 5 * g ** 4 + 4 * (3 - mu) * g ** 3 + 3 * (3 - 2 * mu) * g * g - 2 * mu * g - 2 * mu);
  return { g1, g2 };
}

/** Geocentric L1, L2, L4, L5 from the geocentric Moon state (instantaneous CR3BP geometry, see the header). */
export function earthMoonLagrange(rM, vM, gam) {
  const R = norm3(rM), x = scale3(rM, 1 / R);
  const nrm = cross3(rM, vM), n = scale3(nrm, 1 / norm3(nrm));
  const y = cross3(n, x);
  const c = 0.5, s = Math.sqrt(3) / 2;
  return {
    L1: scale3(x, R * (1 - gam.g1)),
    L2: scale3(x, R * (1 + gam.g2)),
    L4: add3(scale3(x, R * c), scale3(y, R * s)),
    L5: add3(scale3(x, R * c), scale3(y, -R * s)),
  };
}

function wrapPi(a) { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; }

/** Equatorial circular orbit about Earth, as a geocentric ecliptic state. */
function equatorialCircular(r, gmE) {
  const e = OBLIQUITY_DEG * Math.PI / 180, v = Math.sqrt(gmE / r);
  return [r, 0, 0, 0, v * Math.cos(e), -v * Math.sin(e)];
}

/**
 * Tidal acceleration of a body (GM `gm`, at distance d from Earth's centre) at geocentric radius r, as a fraction
 * of Earth's own pull GM_E / r^2. linear: 2 GM r / d^3 (the usual leading term); nearSide: exact on the line
 * towards the body, GM (1/(d-r)^2 - 1/d^2).
 */
export function tidalRatio(gm, d, r, gmE) {
  const g = gmE / (r * r);
  return { linear: 2 * gm * r / (d * d * d) / g, nearSide: gm * (1 / ((d - r) * (d - r)) - 1 / (d * d)) / g };
}

/**
 * Run both models and measure. opts:
 *   { params = DEFAULT_INTERLOPER, sys12 (ecliptic, from interloperSystem; built if absent), h = 300,
 *     sampleDt = DAY, t1 = end of span, particles = DEFAULT_PARTICLES, guard = true (passed to interloperSystem) }
 * Returns { label, tCa, t: Float64Array, series: {...}, ca: {...}, summary: {...}, monthly: [...], wallMs }.
 */
export function measureDrift(opts = {}) {
  const t0w = Date.now();
  const params = opts.params ?? DEFAULT_INTERLOPER;
  const { h = 300, sampleDt = DAY, particles = DEFAULT_PARTICLES } = opts;
  const t1 = opts.t1 ?? (END_JD_TDB - EPOCH_JD_TDB) * DAY;
  const sys12 = opts.sys12 ?? interloperSystem(params, { frame: 'ecliptic', guard: opts.guard ?? true, h });
  if (sys12.frame !== 'ecliptic') throw new Error('measureDrift: sys12 must be in the ecliptic frame');
  const sys11 = realSystem({ frame: 'ecliptic' });
  const cond = interloperConditions(params);
  const ids = sys11.ids, iS = ids.indexOf('sun'), iE = ids.indexOf('earth'), iM = ids.indexOf('moon');
  const gmS = sys11.gms[iS], gmE = sys11.gms[iE], gmM = sys11.gms[iM];
  const gam = collinearGammas(gmM / (gmE + gmM));

  const nb11 = new NBody(sys11.gms, sys11.state, 0), nb12 = new NBody(sys12.gms, sys12.state, 0);
  const pIdx11 = [], pIdx12 = [];
  for (const p of particles) {
    const g = equatorialCircular(p.r, gmE);
    const mk = nb => { const s = nb.state; return g.map((v, k) => v + s[6 * iE + k]); };
    pIdx11.push(nb11.addParticle(mk(nb11)));
    pIdx12.push(nb12.addParticle(mk(nb12)));
  }
  const iI = sys12.ids.length - 1;

  const intervals = Math.ceil(t1 / sampleDt * (1 - 1e-12));
  const dt = t1 / intervals, sub = Math.max(1, Math.ceil(dt / h * (1 - 1e-12))), hs = dt / sub;
  const ns = intervals + 1;
  const F = () => new Float64Array(ns);
  const S = {
    earthDr: F(), embA11: F(), embA12: F(), embE11: F(), embE12: F(), sunDist11: F(), sunDist12: F(),
    moonA11: F(), moonA12: F(), moonE11: F(), moonE12: F(), moonI11: F(), moonI12: F(), moonDr: F(),
    L1: F(), L2: F(), L4: F(), L5: F(), phase11: F(), phase12: F(), phaseDtHours: F(), interloperEarth: F(), interloperSun: F(),
  };
  const P = particles.map(() => ({ dr: F(), dtSec: F() }));
  const t = F();

  const rel = (s, i, j) => [s[6 * i] - s[6 * j], s[6 * i + 1] - s[6 * j + 1], s[6 * i + 2] - s[6 * j + 2]];
  const relv = (s, i, j) => [s[6 * i + 3] - s[6 * j + 3], s[6 * i + 4] - s[6 * j + 4], s[6 * i + 5] - s[6 * j + 5]];
  const fM = gmM / (gmE + gmM);
  const synRate = 2 * Math.PI / (SYNODIC_MONTH_D * DAY);       // rad/s
  const interloperOrbit = [];        // heliocentric osculating elements of the Interloper at epoch, t_ca, end
  const unw = { phase: 0, prevPhase: 0, p: particles.map(() => ({ ang: 0, prev: 0 })) };
  const sampleOne = k => {
    t[k] = k * dt;
    const per = (nb) => {
      const s = nb.state;
      const eh = rel(s, iE, iS), ehv = relv(s, iE, iS);
      const mg = rel(s, iM, iE), mgv = relv(s, iM, iE);
      const emb = add3(eh, scale3(mg, fM)), embv = add3(ehv, scale3(mgv, fM));
      const oE = osculating(emb, embv, gmS + gmE + gmM);
      const oM = osculating(mg, mgv, gmE + gmM);
      const sunG = scale3(eh, -1);
      const phase = wrapPi(Math.atan2(mg[1], mg[0]) - Math.atan2(sunG[1], sunG[0]));
      return { s, eh, mg, mgv, oE, oM, phase, L: earthMoonLagrange(mg, mgv, gam) };
    };
    const a = per(nb11), b = per(nb12);
    S.earthDr[k] = norm3(sub3(b.eh, a.eh));
    S.embA11[k] = a.oE.a; S.embA12[k] = b.oE.a; S.embE11[k] = a.oE.e; S.embE12[k] = b.oE.e;
    S.sunDist11[k] = norm3(a.eh); S.sunDist12[k] = norm3(b.eh);
    S.moonA11[k] = a.oM.a; S.moonA12[k] = b.oM.a; S.moonE11[k] = a.oM.e; S.moonE12[k] = b.oM.e;
    S.moonI11[k] = a.oM.i; S.moonI12[k] = b.oM.i;
    S.moonDr[k] = norm3(sub3(b.mg, a.mg));
    for (const q of ['L1', 'L2', 'L4', 'L5']) S[q][k] = norm3(sub3(b.L[q], a.L[q]));
    S.phase11[k] = a.phase; S.phase12[k] = b.phase;
    // phase difference unwrapped day to day (it can run past half a lunation), as a time at the mean synodic rate
    const dph = wrapPi(b.phase - a.phase);
    unw.phase = k === 0 ? dph : unw.phase + wrapPi(dph - unw.prevPhase);
    unw.prevPhase = dph;
    S.phaseDtHours[k] = unw.phase / synRate / 3600;
    S.interloperEarth[k] = norm3(rel(b.s, iI, iE));
    S.interloperSun[k] = norm3(rel(b.s, iI, iS));
    if (k === 0 || Math.abs(k * dt - cond.tCa) < 1e-6 * dt || k === ns - 1) {
      const o = osculating(rel(b.s, iI, iS), relv(b.s, iI, iS), gmS + sys12.gms[iI]);
      const vInf = o.a < 0 ? Math.sqrt(-(gmS + sys12.gms[iI]) / o.a) : NaN;
      interloperOrbit.push({ t: k * dt, a: o.a, e: o.e, q: o.a * (1 - o.e), iDeg: o.i * 180 / Math.PI, vInf, rSun: S.interloperSun[k], bound: o.a > 0 });
    }
    particles.forEach((p, j) => {
      const ra = rel(a.s, pIdx11[j], iE), va = relv(a.s, pIdx11[j], iE), rb = rel(b.s, pIdx12[j], iE);
      P[j].dr[k] = norm3(sub3(rb, ra));
      const hA = cross3(ra, va);
      const ang = Math.atan2(dot3(cross3(ra, rb), hA) / norm3(hA), dot3(ra, rb));
      const u = unw.p[j];
      u.ang = k === 0 ? ang : u.ang + wrapPi(ang - u.prev);   // unwrapped sample to sample
      u.prev = ang;
      const rate = norm3(hA) / dot3(ra, ra);
      P[j].dtSec[k] = u.ang / rate;
    });
  };
  sampleOne(0);
  let caState = null;
  for (let k = 1; k < ns; k++) {
    for (let j = 0; j < sub; j++) { nb11.step(hs); nb12.step(hs); }
    sampleOne(k);
    if (caState === null && Math.abs(k * dt - cond.tCa) < 1e-6 * dt) caState = { k, s12: Float64Array.from(nb12.state) };
  }

  // --- closest approach: tides
  const ca = {};
  if (caState) {
    const s = caState.s12;
    const dIE = norm3(rel(s, iI, iE)), dME = norm3(rel(s, iM, iE)), dSE = norm3(rel(s, iS, iE));
    const gmI = sys12.gms[iI];
    const radii = { 'LEO (400 km altitude)': 6378.137e3 + 400e3, 'GEO (42,164 km)': 42164e3, 'Moon orbit (measured at t_ca)': dME };
    ca.t = caState.k * dt; ca.dInterloperEarth = dIE; ca.dMoonEarth = dME; ca.dSunEarth = dSE;
    ca.tides = Object.entries(radii).map(([name, r]) => ({
      name, r, interloper: tidalRatio(gmI, dIE, r, gmE), sun: tidalRatio(gmS, dSE, r, gmE),
    }));
  }

  // --- summaries
  const kAt = tt => Math.min(ns - 1, Math.max(0, Math.round(tt / dt)));
  const kCa = kAt(cond.tCa), kYr = kAt(cond.tCa + 365.25 * DAY), kEnd = ns - 1;
  const maxAbs = (arr, k0 = 0, k1 = ns - 1) => { let m = 0, km = k0; for (let k = k0; k <= k1; k++) if (Math.abs(arr[k]) > m) { m = Math.abs(arr[k]); km = k; } return { value: arr[km], abs: m, t: km * dt }; };
  const diff = (a, b) => Float64Array.from(a, (v, k) => b[k] - v);
  const mean = (arr, k0, k1) => { let s = 0; for (let k = k0; k <= k1; k++) s += arr[k]; return s / (k1 - k0 + 1); };
  const dEmbA = diff(S.embA11, S.embA12), dEmbE = diff(S.embE11, S.embE12);
  const dMoonA = diff(S.moonA11, S.moonA12), dMoonE = diff(S.moonE11, S.moonE12), dMoonI = diff(S.moonI11, S.moonI12);
  const dSun = diff(S.sunDist11, S.sunDist12);
  const insol = Float64Array.from(S.sunDist11, (v, k) => (v / S.sunDist12[k]) ** 2 - 1);
  const yearWindow = y => {
    const k0 = kAt(dateToT(`${y}-01-01`)), k1 = Math.min(kEnd, kAt(dateToT(`${y + 1}-01-01`)) - 1);
    let s11 = 0, s12 = 0;
    for (let k = k0; k <= k1; k++) { s11 += 1 / S.sunDist11[k] ** 2; s12 += 1 / S.sunDist12[k] ** 2; }
    return { year: y, meanInsolationRatioMinus1: s12 / s11 - 1, maxAbsInsolation: maxAbs(insol, k0, k1).abs, maxAbsDistM: maxAbs(dSun, k0, k1).abs };
  };
  const after = Math.min(kEnd, kCa + 1);
  const summary = {
    earth: {
      drAtCaPlus1yr: S.earthDr[kYr], drAtEnd: S.earthDr[kEnd],
      embDaAtCaPlus1yr: dEmbA[kYr], embDaMeanAfterCa: mean(dEmbA, after, kEnd), embDeAtCaPlus1yr: dEmbE[kYr],
      embA11AtCaPlus1yr: S.embA11[kYr],
    },
    sun: {
      maxAbsDistChange: maxAbs(dSun), maxAbsInsolation: maxAbs(insol),
      perYear: [2089, 2090, 2091, 2092, 2093, 2094, 2095, 2096, 2097].filter(y => dateToT(`${y}-01-01`) < t1).map(yearWindow),
    },
    moon: {
      deAtCaPlus1yr: dMoonE[kYr], maxAbsDe: maxAbs(dMoonE), deMeanYearAfterCa: mean(dMoonE, after, kYr),
      daAtCaPlus1yr: dMoonA[kYr], maxAbsDa: maxAbs(dMoonA), daMeanYearAfterCa: mean(dMoonA, after, kYr),
      diAtCaPlus1yr: dMoonI[kYr], maxAbsDi: maxAbs(dMoonI),
      drAtCaPlus1yr: S.moonDr[kYr], drAtEnd: S.moonDr[kEnd], maxDr: maxAbs(S.moonDr),
      phaseDtHoursAtCaPlus1yr: S.phaseDtHours[kYr], phaseDtHoursAtEnd: S.phaseDtHours[kEnd],
      e11Range: [Math.min(...S.moonE11), Math.max(...S.moonE11)],
    },
    lagrange: Object.fromEntries(['L1', 'L2', 'L4', 'L5'].map(q => [q, { atCaPlus1yr: S[q][kYr], atEnd: S[q][kEnd], max: maxAbs(S[q]).abs }])),
    particles: particles.map((p, j) => ({ name: p.name, r: p.r, drAtCaPlus1yr: P[j].dr[kYr], dtSecAtCaPlus1yr: P[j].dtSec[kYr], drAtEnd: P[j].dr[kEnd], dtSecAtEnd: P[j].dtSec[kEnd] })),
  };

  // --- month by month (first of each month, TDB)
  const monthly = [];
  for (let y = 2089; y <= 2097; y++) for (let m = 1; m <= 12; m++) {
    const tm = dateToT(`${y}-${String(m).padStart(2, '0')}-01`);
    if (tm <= 0 || tm > t1 + 1e-6) continue;
    const k = kAt(tm);
    monthly.push({
      date: tToDate(k * dt).slice(0, 10), t: k * dt,
      earthDrKm: S.earthDr[k] / 1e3, embDaKm: dEmbA[k] / 1e3, sunDistChangeKm: dSun[k] / 1e3, insolationPct: insol[k] * 100,
      moonDrKm: S.moonDr[k] / 1e3, moonDe: dMoonE[k], moonDaKm: dMoonA[k] / 1e3, moonDiDeg: dMoonI[k] * 180 / Math.PI,
      moonPhaseDtHours: S.phaseDtHours[k],
      L1Km: S.L1[k] / 1e3, L2Km: S.L2[k] / 1e3, L4Km: S.L4[k] / 1e3, L5Km: S.L5[k] / 1e3,
      particles: particles.map((p, j) => ({ name: p.name, drKm: P[j].dr[k] / 1e3, dtSec: P[j].dtSec[k] })),
    });
  }

  return {
    label: FICTION_LABEL, fiction: true, params, h: hs, sampleDt: dt, t1, tCa: cond.tCa,
    t, series: { ...S, dEmbA, dEmbE, dMoonA, dMoonE, dMoonI, dSun, insol, particles: P },
    ca, summary, monthly, interloperOrbit, solve: sys12.solve, guard: sys12.guard, wallMs: Date.now() - t0w,
  };
}
