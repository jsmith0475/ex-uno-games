// Independent reference for checking scenarios/noah-protocol/core/rendezvous.js (the stub window provider).
// Written from first principles. It imports NOTHING from scenarios/noah-protocol/core: the test file does the comparing.
// Frame: geocentric, mean equator and equinox of date (the frame GMST refers to). Units: SI inside, game minutes
// (from 2097-01-01T00:00Z) at the edges. Sites are treated as points on a sphere at the given latitude, which is
// the convention the stub uses; geodeticOffsetDeg() quantifies what that convention costs.

export const GAME_EPOCH_MS = Date.UTC(2097, 0, 1, 0, 0, 0);
// Constants taken from independent sources (EGM2008 C20, WGS-84 R and omega, DE430 GM) so a typo in the stub's
// constants would show up as a difference, not be copied.
export const MU = 3.986004415e14;                       // m^3/s^2 (EGM2008)
export const RE = 6378136.3;                            // m (EGM2008 reference radius)
export const J2 = -(-4.84165143790815e-4) * Math.sqrt(5); // EGM2008 normalised C20 -> J2 = 1.0826267e-3
export const OMEGA_E = 7.292115e-5;                     // rad/s (IERS conventional mean)
// Altitudes are heights above the WGS-84 equatorial radius (the datum heights are quoted against); RE above is
// only the reference radius that goes with the EGM2008 J2 value. Mixing them would shift radii by 0.7 m.
export const ALT_DATUM = 6378137.0;
const D = Math.PI / 180, TAU = 2 * Math.PI;
const wrapPi = a => { a = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI; return a; };
const wrap2 = a => ((a % TAU) + TAU) % TAU;

// ------------------------------------------------------------------ vectors
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => Math.hypot(a[0], a[1], a[2]);
export const unit = a => { const n = norm(a); return [a[0] / n, a[1] / n, a[2] / n]; };
const add = (a, b, s = 1) => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

// ------------------------------------------------------------------ time and Earth rotation
export function jdUTC(min) { return 2440587.5 + (GAME_EPOCH_MS + min * 60000) / 86400000; }

/** GMST, IAU 2006 (Capitaine et al. 2003, IERS Conventions 2010 eq. 5.32): ERA plus the full precession polynomial.
 *  ut1MinusUtc and ttMinusUt1 in seconds. Defaults: UT1=UTC, TT-UT1 = 69.184 s (TAI-UTC 37 s today). */
export function gmst2006(min, { ut1MinusUtc = 0, ttMinusUt1 = 69.184 } = {}) {
  const jdUT1 = jdUTC(min) + ut1MinusUtc / 86400;
  const Du = jdUT1 - 2451545.0;
  // Du's fraction of a day is jdUT1's fraction, since 2451545.0 is a whole number; splitting keeps precision.
  const frac = jdUT1 % 1;
  const era = TAU * ((frac + 0.7790572732640 + 0.00273781191135448 * Du) % 1);
  const T = (Du + ttMinusUt1 / 86400) / 36525;
  const arcsec = 0.014506 + 4612.156534 * T + 1.3915817 * T * T - 0.00000044 * T ** 3
    - 0.000029956 * T ** 4 - 0.0000000368 * T ** 5;
  return wrap2(era + arcsec / 3600 * D);
}

/** GMST, IAU 1982 (Aoki et al. 1982), full polynomial in seconds of time, with the T^2 and T^3 terms. */
export function gmst1982(min, { ut1MinusUtc = 0 } = {}) {
  const jd = jdUTC(min) + ut1MinusUtc / 86400;
  const jd0 = Math.floor(jd - 0.5) + 0.5;              // previous 0h UT1
  const secOfDay = (jd - jd0) * 86400;
  const Tu = (jd0 - 2451545.0) / 36525;
  const s = 24110.54841 + 8640184.812866 * Tu + 0.093104 * Tu * Tu - 6.2e-6 * Tu ** 3 + 1.002737909350795 * secOfDay;
  return wrap2((s % 86400) / 86400 * TAU);
}

/** Difference a - b of two angles in seconds of time (sidereal angle 2pi = 86400 s). */
export const angleToTimeSec = (a, b) => wrapPi(a - b) / TAU * 86400;

// ------------------------------------------------------------------ geometry
/** Site unit vector in the inertial frame (spherical Earth, latitude taken as geocentric). */
export function siteEci(site, min, gmst = gmst2006) {
  const lam = site.lon * D + gmst(min), ph = site.lat * D;
  return [Math.cos(ph) * Math.cos(lam), Math.cos(ph) * Math.sin(lam), Math.sin(ph)];
}
/** Local east and north unit vectors at the site, inertial frame. */
export function siteEastNorth(site, min, gmst = gmst2006) {
  const lam = site.lon * D + gmst(min), ph = site.lat * D;
  return {
    east: [-Math.sin(lam), Math.cos(lam), 0],
    north: [-Math.sin(ph) * Math.cos(lam), -Math.sin(ph) * Math.sin(lam), Math.cos(ph)],
  };
}
/** Orbit-normal unit vector (angular momentum direction) for inclination i and node Omega (radians). */
export function orbitNormal(inc, raan) { return [Math.sin(inc) * Math.sin(raan), -Math.sin(inc) * Math.cos(raan), Math.cos(inc)]; }
/** Position unit vector at argument of latitude u in the plane (inc, raan). */
export function inPlane(inc, raan, u) {
  const cO = Math.cos(raan), sO = Math.sin(raan), cu = Math.cos(u), su = Math.sin(u), ci = Math.cos(inc), si = Math.sin(inc);
  return [cO * cu - sO * su * ci, sO * cu + cO * su * ci, su * si];
}
/** Argument of latitude of the projection of unit vector r onto the plane (inc, raan). */
export function argLatOf(r, inc, raan) {
  const nodeDir = [Math.cos(raan), Math.sin(raan), 0];
  const h = orbitNormal(inc, raan);
  const y = cross(h, nodeDir);                        // in-plane, 90 deg ahead of the node
  return Math.atan2(dot(r, y), dot(r, nodeDir));
}

// ------------------------------------------------------------------ J2 secular theory (first order, Kozai/Brouwer)
// For a circular orbit of mean semi-major axis a, with p = a(1-e^2):
//   dOmega/dt = -3/2 n J2 (R/p)^2 cos i
//   domega/dt =  3/4 n J2 (R/p)^2 (5 cos^2 i - 1)
//   dM/dt     =  n [1 + 3/4 J2 (R/p)^2 sqrt(1-e^2) (3 cos^2 i - 1)]
export function secularRates(aM, incRad, e = 0) {
  const n = Math.sqrt(MU / aM ** 3), p = aM * (1 - e * e), q = J2 * (RE / p) ** 2, c = Math.cos(incRad);
  const raanDot = -1.5 * n * q * c;
  const argpDot = 0.75 * n * q * (5 * c * c - 1);
  const mDot = n * (1 + 0.75 * q * Math.sqrt(1 - e * e) * (3 * c * c - 1));
  return { n, raanDot, argpDot, mDot, uDot: argpDot + mDot };  // rad/s
}

// ------------------------------------------------------------------ numerical integration, point mass + J2
export function accelJ2(r) {
  const [x, y, z] = r, r2 = x * x + y * y + z * z, rn = Math.sqrt(r2), r3 = r2 * rn;
  const k = 1.5 * J2 * MU * RE * RE / (r2 * r3), z2 = 5 * z * z / r2;
  return [-MU * x / r3 + k * x * (z2 - 1), -MU * y / r3 + k * y * (z2 - 1), -MU * z / r3 + k * z * (z2 - 3)];
}
/** Classical RK4 on (r, v), fixed step h seconds. Calls sample(t, r, v) every `every` steps. */
export function integrate(r0, v0, tEnd, h, sample, every = 1) {
  let r = r0.slice(), v = v0.slice(), t = 0, k = 0;
  sample(0, r, v);
  while (t < tEnd - 1e-9) {
    const a1 = accelJ2(r);
    const r2 = add(r, v, h / 2), v2 = add(v, a1, h / 2), a2 = accelJ2(r2);
    const r3 = add(r, v2, h / 2), v3 = add(v, a2, h / 2), a3 = accelJ2(r3);
    const r4 = add(r, v3, h), v4 = add(v, a3, h), a4 = accelJ2(r4);
    r = [0, 1, 2].map(j => r[j] + h / 6 * (v[j] + 2 * v2[j] + 2 * v3[j] + v4[j]));
    v = [0, 1, 2].map(j => v[j] + h / 6 * (a1[j] + 2 * a2[j] + 2 * a3[j] + a4[j]));
    t += h; k++;
    if (k % every === 0) sample(t, r, v);
  }
  return { r, v };
}
function linfit(xs, ys) {
  const n = xs.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i]; }
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  return { slope, icpt: (sy - slope * sx) / n };
}
/** Integrate a near-circular orbit started at the ascending node with tangential speed vScale * sqrt(mu/r),
 *  fit secular node and argument-of-latitude drift. Returns rates in rad/s plus the mean radius. */
export function fitJ2Drift({ rStart, incRad, days = 4, h = 5, vScale = null }) {
  // Default speed: circular for the true radial pull at the node (z = 0), mu/r^2 (1 + 3/2 J2 (R/r)^2).
  const vs = vScale ?? Math.sqrt(1 + 1.5 * J2 * (RE / rStart) ** 2);
  const v0 = vs * Math.sqrt(MU / rStart);
  const r0 = [rStart, 0, 0], vv = [0, v0 * Math.cos(incRad), v0 * Math.sin(incRad)];
  const ts = [], Om = [], U = [], R = [];
  let lastO = 0, lastU = 0, offO = 0, offU = 0;
  integrate(r0, vv, days * 86400, h, (t, r, v) => {
    const hv = cross(r, v), equatorial = incRad === 0;
    const O = equatorial ? 0 : Math.atan2(hv[0], -hv[1]);   // the node is undefined for an equatorial orbit
    const inc = Math.acos(hv[2] / norm(hv));
    const u = equatorial ? Math.atan2(r[1], r[0]) : argLatOf(unit(r), inc, O);
    if (ts.length) { if (O - lastO > Math.PI) offO -= TAU; if (O - lastO < -Math.PI) offO += TAU; if (u - lastU < -Math.PI) offU += TAU; if (u - lastU > Math.PI) offU -= TAU; }
    lastO = O; lastU = u;
    ts.push(t); Om.push(O + offO); U.push(u + offU); R.push(norm(r));
  }, 12);
  // Fit over a whole number of orbits' worth of samples (short-period terms are 2u; many revs make them negligible).
  const raanDot = linfit(ts, Om).slope, uDot = linfit(ts, U).slope;
  const meanR = R.reduce((s, x) => s + x, 0) / R.length;
  return { raanDot, uDot, meanR, minR: Math.min(...R), maxR: Math.max(...R) };
}

/** Fit at a given GEOMETRIC mean radius: adjust the start radius until the time-averaged radius is meanR. */
export function fitJ2DriftAtMeanRadius({ meanR, incRad, days = 4, h = 5 }) {
  let rStart = meanR, fit;
  for (let k = 0; k < 4; k++) { fit = fitJ2Drift({ rStart, incRad, days, h }); rStart += meanR - fit.meanR; }
  return { ...fit, rStart };
}

// ------------------------------------------------------------------ launch azimuth from the plane geometry
/** Inertial launch azimuth (deg, clockwise from north) for a launch from site at time min into the plane with
 *  normal h: the in-plane direction of motion at the site is h x r. */
export function azimuthFromPlane(site, min, h, gmst = gmst2006) {
  const r = siteEci(site, min, gmst), { east, north } = siteEastNorth(site, min, gmst);
  const vdir = unit(cross(h, r));
  return wrap2(Math.atan2(dot(vdir, east), dot(vdir, north))) / D;
}

// ------------------------------------------------------------------ vis-viva Hohmann
export function hohmannVisViva(r1, r2, mu = MU) {
  const a = (r1 + r2) / 2;
  const vPeri = Math.sqrt(mu * (2 / r1 - 1 / a)), vApo = Math.sqrt(mu * (2 / r2 - 1 / a));
  const vc1 = Math.sqrt(mu / r1), vc2 = Math.sqrt(mu / r2);
  return { dv1: vPeri - vc1, dv2: vc2 - vApo, dv: (vPeri - vc1) + (vc2 - vApo), halfSec: Math.PI * Math.sqrt(a ** 3 / mu), vApo, vc2 };
}
/** Cheapest split of a plane change di between the two Hohmann burns (1-D search), and the cost of doing it
 *  all at the parking orbit, all at the target, or all with the circularisation burn. m/s. */
export function planeChangeOptions(r1, r2, di) {
  const H = hohmannVisViva(r1, r2), vc1 = Math.sqrt(MU / r1), vPeri = H.dv1 + vc1;
  const burn = (va, vb, ang) => Math.sqrt(va * va + vb * vb - 2 * va * vb * Math.cos(ang));
  const cost = f => burn(vc1, vPeri, f * di) + burn(H.vApo, H.vc2, (1 - f) * di);
  let best = { f: 0, dv: cost(0) };
  for (let f = 0; f <= 1.0000001; f += 0.0005) { const c = cost(f); if (c < best.dv) best = { f, dv: c }; }
  return {
    separateAtParking: H.dv + 2 * vc1 * Math.sin(di / 2),
    separateAtTarget: H.dv + 2 * H.vc2 * Math.sin(di / 2),
    combinedWithCirc: cost(0),
    bestSplit: best,
  };
}

// ------------------------------------------------------------------ brute-force plane crossings
/** Times in [from, to) where the site crosses the plane (sign change of h.r), found by scanning and bisection.
 *  planeAt(t) -> {inc, raan} radians. Returns [{t, kind:'ascending'|'descending'}]: ascending = site on the
 *  northbound half of the orbit (cos of its argument of latitude > 0). */
export function crossings(site, planeAt, from, to, step = 1, gmst = gmst2006) {
  const f = t => { const p = planeAt(t); return dot(orbitNormal(p.inc, p.raan), siteEci(site, t, gmst)); };
  const out = []; let t0 = from, f0 = f(from);
  for (let t1 = from + step; t1 <= to + step; t1 += step) {
    const f1 = f(t1);
    if (f0 === 0 || f0 * f1 < 0) {
      let a = t0, b = t1, fa = f0;
      for (let k = 0; k < 60; k++) { const m = (a + b) / 2, fm = f(m); if (fa * fm <= 0) b = m; else { a = m; fa = fm; } }
      const tc = (a + b) / 2;
      if (tc >= from && tc < to) {
        const p = planeAt(tc), u = argLatOf(siteEci(site, tc, gmst), p.inc, p.raan);
        out.push({ t: tc, kind: Math.cos(u) > 0 ? 'ascending' : 'descending' });
      }
    }
    t0 = t1; f0 = f1;
  }
  return out;
}
/** Times of closest approach of the site to the plane (local minima of |h.r| that do not reach zero). */
export function closestApproaches(site, planeAt, from, to, step = 2, gmst = gmst2006) {
  const g = t => { const p = planeAt(t); return Math.abs(dot(orbitNormal(p.inc, p.raan), siteEci(site, t, gmst))); };
  const out = [];
  for (let t = from + step; t < to - step; t += step) {
    if (g(t) < g(t - step) && g(t) <= g(t + step)) {
      let a = t - step, b = t + step;                  // golden-section refine
      for (let k = 0; k < 80; k++) { const m1 = a + (b - a) * 0.382, m2 = a + (b - a) * 0.618; if (g(m1) < g(m2)) b = m2; else a = m1; }
      const tm = (a + b) / 2;
      out.push({ t: tm, sepDeg: Math.asin(g(tm)) / D });
    }
  }
  return out;
}

// ------------------------------------------------------------------ phasing: propagate lift and ship
// Each body is a set of mean elements propagated with secular J2 (or none). Position from Kepler's equation.
function keplerE(M, e) { let E = M; for (let k = 0; k < 30; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); return E; }
export function posFromElements({ a, e, inc, raan, argp, M }) {
  const E = keplerE(M, e), nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  const r = a * (1 - e * Math.cos(E));
  return scale(inPlane(inc, raan, argp + nu), r);
}
/** Advance mean elements by dt seconds. j2: whether to apply the secular J2 rates. */
export function advance(el, dt, j2 = true) {
  if (!j2) { const n = Math.sqrt(MU / el.a ** 3); return { ...el, M: el.M + n * dt }; }
  const s = secularRates(el.a, el.inc, el.e);
  return { ...el, raan: el.raan + s.raanDot * dt, argp: el.argp + s.argpDot * dt, M: el.M + s.mDot * dt };
}

/**
 * Re-fly one stub window with an independent model and return the miss at the start of the docking allowance.
 *  model 'asStub'   : lift Keplerian in the parking orbit and on the transfer, lift's plane frozen at insertion;
 *                     ship with secular J2. This is what the stub assumes; a near-zero miss shows its arithmetic.
 *  model 'j2'       : lift AND ship both with secular J2 throughout (node, perigee and mean anomaly rates at their
 *                     own altitude and inclination), the transfer an ellipse with its own J2 rates.
 *  model 'j2Fixed'  : as 'j2', but with the wait recomputed by the fix proposed in the report (see suggestedWait).
 * Plane-change windows: the lift starts in the plane it reaches by launching due east (inclination |lat|) and
 * makes the plane change at the first node crossing (instantaneous, no time cost).
 */
export function reflyWindow(site, orbit, w, model, allow) {
  const inc = orbit.incDeg * D, aT = ALT_DATUM + orbit.altKm * 1000, aP = ALT_DATUM + allow.parkingAltKm * 1000;
  const sec = m => (m - orbit.epochMin) * 60;
  // Ship mean elements at its epoch, then at any time.
  const ship0 = { a: aT, e: 0, inc, raan: orbit.raanDeg * D, argp: 0, M: orbit.argLatDeg * D };
  const shipAt = m => advance(ship0, sec(m), true);
  const planeChange = w.pass === 'plane-change';
  const j2 = model !== 'asStub';
  let launch = w.launch, nodeOffset = 0;
  if (model === 'j2FixedPlane' && !planeChange) {
    // Aim at the plane the ship will have at arrival: the lift's node regresses faster, so launch into a plane
    // whose node is ahead of the ship's by the differential regression over the wait and the transfer.
    // Fixed-point iteration: the offset depends on the wait, which depends on the launch time.
    const at = (aP + aT) / 2, et = (aT - aP) / (aT + aP);
    const dP = secularRates(aP, inc).raanDot, dS = secularRates(aT, inc).raanDot, dX = secularRates(at, inc, et).raanDot;
    const half = Math.PI * Math.sqrt(at ** 3 / MU);
    let waitGuess = reflyWindow(site, orbit, w, 'j2Fixed', allow).waitMin;
    for (let it = 0; it < 6; it++) {
      nodeOffset = (dS - dP) * (allow.ascentMin * 60 + waitGuess * 60) + (dS - dX) * half;
      const f = t => dot(orbitNormal(inc, shipAt(t).raan + nodeOffset), siteEci(site, t));
      // the crossing of the same kind closest to the stub's launch
      let best = null;
      for (let t = w.launch - 30; t < w.launch + 30; t += 0.5) if (f(t) * f(t + 0.5) <= 0) {
        let lo = t, hi = t + 0.5; for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m; }
        const tc = (lo + hi) / 2, u = argLatOf(siteEci(site, tc), inc, shipAt(tc).raan + nodeOffset);
        const kind = Math.cos(u) > 0 ? 'ascending' : 'descending';
        if (kind === w.pass && (best === null || Math.abs(tc - w.launch) < Math.abs(best - w.launch))) best = tc;
      }
      launch = best ?? w.launch;
      const rs0 = siteEci(site, launch), raan0 = shipAt(launch).raan + nodeOffset;
      const l0 = { a: aP, e: 0, inc, raan: raan0, argp: 0, M: argLatOf(rs0, inc, raan0) + allow.downrangeDeg * D };
      const wNew = suggestedWait(l0, shipAt(launch + allow.ascentMin), allow, orbit);
      if (Math.abs(wNew - waitGuess) < 1e-3) break;
      waitGuess = wNew;
    }
  }
  const insertT = launch + allow.ascentMin;
  // Launch geometry: the lift's plane at launch is the plane through the site and (for in-plane windows) the
  // ship's node at launch; for plane-change windows the due-east plane, which shares the ship's node.
  const sL = shipAt(launch);
  const rs = siteEci(site, launch);
  let liftInc = inc, liftRaan = sL.raan + nodeOffset;
  if (planeChange) {
    const { east } = siteEastNorth(site, launch);
    const h = unit(cross(rs, east));
    liftInc = Math.acos(h[2]); liftRaan = Math.atan2(h[0], -h[1]);
  }
  const u0 = argLatOf(rs, liftInc, liftRaan) + allow.downrangeDeg * D;
  const sI = shipAt(insertT);
  let lift = { a: aP, e: 0, inc: liftInc, raan: liftRaan, argp: 0, M: u0 };
  let wait = w.waitMin;
  if (model === 'j2Fixed' || model === 'j2FixedPlane') wait = suggestedWait(lift, sI, allow, orbit);
  // Parking orbit. In 'asStub' the lift's node rides with the ship's (the stub compares arguments of latitude
  // only, which is the same as assuming one shared, regressing plane).
  lift = advance(lift, wait * 60, j2);
  if (!j2) lift.raan = shipAt(insertT + wait).raan;
  // Transfer burn: ellipse with perigee at the current position, apogee at aT.
  const at = (aP + aT) / 2, et = (aT - aP) / (aT + aP);
  const uBurn = lift.argp + lift.M;
  let tr = { a: at, e: et, inc: lift.inc, raan: lift.raan, argp: uBurn, M: 0 };
  const halfSec = Math.PI * Math.sqrt(at ** 3 / MU);
  tr = advance(tr, halfSec, j2);
  if (!j2) tr.raan = shipAt(insertT + wait + halfSec / 60).raan;
  let pL = posFromElements(tr);
  const tArr = insertT + wait + halfSec / 60;
  const sh = shipAt(tArr);
  const pS = posFromElements(sh);
  if (planeChange) {
    // Rotate the lift's arrival point into the ship's plane about the common line of nodes (a plane change made
    // at a node is a rotation about that line), so the miss measures phasing, not the plane change itself.
    const uL = argLatOf(unit(pL), tr.inc, tr.raan) + Math.cos(sh.inc) * wrapPi(tr.raan - sh.raan);
    pL = scale(inPlane(sh.inc, sh.raan, uL), norm(pL));
  }
  const d = add(pL, pS, -1);
  const hS = orbitNormal(sh.inc, sh.raan), rHat = unit(pS), tHat = cross(hS, rHat);
  return { missKm: norm(d) / 1000, alongKm: dot(d, tHat) / 1000, crossKm: dot(d, hS) / 1000, radialKm: dot(d, rHat) / 1000,
    waitMin: wait, launchMin: launch, arriveMin: tArr };
}

/** The wait the stub should compute if the lift had its J2 rates too: solve for the wait so that the lift's
 *  argument of latitude at the end of the transfer equals the ship's. Closed form (rates are constant). */
export function suggestedWait(lift, shipAtInsert, allow, orbit) {
  const aT = ALT_DATUM + orbit.altKm * 1000, aP = ALT_DATUM + allow.parkingAltKm * 1000;
  const sp = secularRates(aP, lift.inc), ss = secularRates(aT, shipAtInsert.inc);
  const at = (aP + aT) / 2, et = (aT - aP) / (aT + aP), st = secularRates(at, lift.inc, et);
  const halfSec = Math.PI * Math.sqrt(at ** 3 / MU);
  // u gained on the transfer: pi (perigee to apogee in M) + perigee drift, but M reaches pi a bit early;
  // at the stub's halfSec the mean anomaly is mDot*halfSec, whose true anomaly is ~ that near apogee.
  const transferGain = st.mDot * halfSec + st.argpDot * halfSec;
  // Match the along-track position u + Omega cos i (not u alone): the lift's node regresses faster than the
  // ship's, so equal arguments of latitude measured from two different nodes are not the same place.
  const c = Math.cos(shipAtInsert.inc);
  // (node difference taken modulo 2pi first: c * Omega is not invariant under Omega -> Omega + 2pi)
  const uL0 = lift.argp + lift.M + c * wrapPi(lift.raan - shipAtInsert.raan), uS0 = shipAtInsert.argp + shipAtInsert.M;
  const lRate = sp.uDot + c * sp.raanDot, sRate = ss.uDot + c * ss.raanDot;
  const gain = transferGain + c * st.raanDot * halfSec;
  // uL0 + lRate*W + gain = uS0 + sRate*(W + halfSec)  (mod 2pi)
  const W = wrap2(uS0 + sRate * halfSec - uL0 - gain) / (lRate - sRate);
  return W / 60;
}

/** How far the geodetic latitude used for the sites moves the site off a geocentric sphere direction (deg). */
export function geodeticOffsetDeg(latDeg) {
  const f = 1 / 298.257223563, e2 = f * (2 - f), ph = latDeg * D;
  return latDeg - Math.atan((1 - e2) * Math.tan(ph)) / D;
}
export const DEG = D;
