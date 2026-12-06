// The Noah Protocol: "when can a lift from this site meet that fleet ship?"
//
// THE CONTRACT. The game never computes orbits itself; it asks a rendezvous provider. A provider is an object:
//   id            short id, e.g. 'stub-j2' or 'nbody'
//   label         one line for the screen, saying what the provider does and does not model
//   isStub        true while the answer is not from the n-body engine
//   windows(q)    q = { site: {lat, lon}, orbit: ORBIT, from, to, dvMax? }  (from/to in game minutes)
//                 -> [WINDOW] sorted by launch time, every window whose launch lies in [from, to)
//   landing(q)    q = { site, orbit, from } -> { deorbit, touchdown } the next time a craft in ORBIT can come
//                 down at site (minutes)
//   state(orbit, t) -> { raanDeg, argLatDeg, nodeLonDeg }  where the orbit's node is (inertial and over Earth)
// ORBIT = { incDeg, raanDeg, altKm, argLatDeg, epochMin }: a circular orbit, its node and the ship's argument of
//   latitude at game minute epochMin. The game re-anchors it (new epochMin) when a scripted event moves a ship.
// WINDOW = { launch, open, close, insert, arrive, waitMin, flightMin, pass, azimuthDeg,
//            dv: { ascent, plane, transfer, docking, total } (m/s), provider }
//
// THIS FILE: the STUB provider. It is real two-body geometry for a rotating Earth with J2 node regression,
// nothing more. It does NOT model the Interloper, the Moon, the Sun, drag or a real ascent: in stub mode the
// Interloper's effect on the fleet is a scripted game event (see events.js), labelled as such on screen. When the
// n-body engine lands, a provider with the same contract replaces this one and the game code does not change.
// Every allowance below is a stated number, not a computed one.
import { gmstRad } from './time.js';

export const EARTH = Object.freeze({
  mu: 3.986004418e14,        // m^3/s^2 (IERS)
  R: 6378137,                // m, equatorial (WGS-84)
  J2: 1.08262668e-3,         // (EGM-96)
  omega: 7.2921159e-5,       // rad/s, rotation rate
});
export const STUB_ALLOWANCES = Object.freeze({
  parkingAltKm: 200,         // the lift's first orbit
  ascentLoss: 1800,          // m/s gravity + drag + steering losses, a textbook allowance for Earth
  ascentMin: 10,             // minutes from lift-off to the parking orbit
  downrangeDeg: 15,          // how far round the orbit the craft is when it reaches the parking orbit
  halfWidthMin: 5,           // a window stays open this long either side of the exact plane crossing
  dockingDv: 30,             // m/s for the final approach
  dockingMin: 45,            // minutes from arrival to hard dock
  entryMin: 60,              // minutes from the deorbit burn to touchdown
});
const D2R = Math.PI / 180, TAU = 2 * Math.PI;
const wrap = a => ((a % TAU) + TAU) % TAU;

export function circVel(altKm) { return Math.sqrt(EARTH.mu / (EARTH.R + altKm * 1000)); }
export function meanMotion(altKm) { return Math.sqrt(EARTH.mu / Math.pow(EARTH.R + altKm * 1000, 3)); } // rad/s

/** Secular J2 rates for a circular orbit, rad per minute: node regression and argument-of-latitude rate. */
export function orbitRates(orbit) {
  const n = meanMotion(orbit.altKm), a = EARTH.R + orbit.altKm * 1000;
  const k = 0.75 * EARTH.J2 * (EARTH.R / a) ** 2, c = Math.cos(orbit.incDeg * D2R);
  const raanDot = -2 * k * n * c;                                      // -1.5 n J2 (R/a)^2 cos i
  const uDot = n * (1 + k * (3 * c * c - 1)) + k * n * (5 * c * c - 1); // dM/dt + domega/dt
  return { raanDot: raanDot * 60, uDot: uDot * 60, n: n * 60 };
}
export function raanAt(orbit, t) { return wrap(orbit.raanDeg * D2R + orbitRates(orbit).raanDot * (t - orbit.epochMin)); }
export function argLatAt(orbit, t) { return wrap(orbit.argLatDeg * D2R + orbitRates(orbit).uDot * (t - orbit.epochMin)); }

/** Hohmann transfer between circular orbits, m/s, and its half period in minutes. */
export function hohmann(fromKm, toKm) {
  const r1 = EARTH.R + fromKm * 1000, r2 = EARTH.R + toKm * 1000, at = (r1 + r2) / 2, mu = EARTH.mu;
  const dv1 = Math.sqrt(mu / r1) * (Math.sqrt(2 * r2 / (r1 + r2)) - 1);
  const dv2 = Math.sqrt(mu / r2) * (1 - Math.sqrt(2 * r1 / (r1 + r2)));
  return { dv: Math.abs(dv1) + Math.abs(dv2), halfMin: Math.PI * Math.sqrt(at ** 3 / mu) / 60 };
}

// The site's angle from the orbit's ascending node, measured in the equator, and how fast it grows (rad/min).
export function siteAngle(site, orbit, t) { return wrap(site.lon * D2R + gmstRad(t) - raanAt(orbit, t)); }
export function siteAngleRate(orbit) { return EARTH.omega * 60 - orbitRates(orbit).raanDot; }

/** Times in [from, to) when the site is at angle target from the node (rad). Linear in t, so solved exactly. */
export function passTimes(site, orbit, target, from, to) {
  const rate = siteAngleRate(orbit), period = TAU / rate, out = [];
  for (let t = from + wrap(target - siteAngle(site, orbit, from)) / rate; t < to; t += period) out.push(t);
  return out;
}

/** The plane-crossing geometry for a site and orbit: one or two passes a day. */
export function passGeometry(site, orbit) {
  const phi = site.lat * D2R, inc = orbit.incDeg * D2R;
  const x = Math.tan(phi) / Math.tan(inc);
  if (inc >= Math.abs(phi) && Math.abs(x) <= 1) {
    const a = Math.asin(x), u = Math.asin(Math.min(1, Math.sin(phi) / Math.sin(inc)));
    const az = Math.asin(Math.min(1, Math.cos(inc) / Math.cos(phi)));
    if (Math.abs(x) >= 1 - 1e-12) return [{ pass: 'ascending', angle: a, u, azimuth: az, planeDeg: 0 }];
    return [
      { pass: 'ascending', angle: a, u, azimuth: az, planeDeg: 0 },
      { pass: 'descending', angle: Math.PI - a, u: Math.PI - u, azimuth: Math.PI - az, planeDeg: 0 },
    ];
  }
  // The site never sits under the plane: launch due east when it is closest and change plane in orbit.
  const s = Math.sign(phi) || 1;
  return [{ pass: 'plane-change', angle: s * Math.PI / 2, u: s * Math.PI / 2, azimuth: Math.PI / 2, planeDeg: Math.abs(site.lat) - orbit.incDeg }];
}

/** One window for pass g launching at `launch`. shipArgLat(orbit, t) says where the ship is (rad); the n-body
 *  provider (rendezvous_nbody.js) passes its own, so the lift arithmetic below is shared by both providers. */
export function windowAt(site, orbit, g, launch, shipArgLat = argLatAt, providerId = 'stub-j2') {
  const A = STUB_ALLOWANCES;
  const vp = circVel(A.parkingAltKm);
  const vrot = EARTH.omega * EARTH.R * Math.cos(site.lat * D2R);
  const ascent = vp + A.ascentLoss - vrot * Math.sin(g.azimuth);
  const plane = 2 * vp * Math.sin(Math.abs(g.planeDeg) * D2R / 2);
  const hm = hohmann(A.parkingAltKm, orbit.altKm);
  const insert = launch + A.ascentMin;
  // Phasing: the lift waits in the lower, faster parking orbit until the ship is the right angle ahead to start
  // the Hohmann transfer, so both arrive together. Every craft moves at its J2 along-track rate (argument of
  // latitude plus node drift seen along the track), so lift, transfer ellipse and ship share one convention.
  const liftInc = g.planeDeg ? Math.abs(site.lat) : orbit.incDeg;
  const cosI = Math.cos(orbit.incDeg * D2R);
  const along = o => { const r = orbitRates(o); return r.uDot + cosI * r.raanDot; };
  const nP = along({ incDeg: liftInc, altKm: A.parkingAltKm });
  const nT = along(orbit);
  const nX = along({ incDeg: liftInc, altKm: (A.parkingAltKm + orbit.altKm) / 2 });
  const uLift = wrap(g.u + A.downrangeDeg * D2R);
  const lead = wrap(shipArgLat(orbit, insert) - uLift);          // how far the ship is ahead at insertion
  const need = wrap((nX - nT) * hm.halfMin);                   // lead wanted when the transfer starts
  const waitMin = wrap(lead - need) / (nP - nT);
  // While it waits, the lower orbit's node drifts away from the ship's: the crew trims that out of plane at the
  // end. Cost: v * (node gap) * sin(i), added to the final approach.
  const rP = orbitRates({ incDeg: liftInc, altKm: A.parkingAltKm }).raanDot, rT = orbitRates(orbit).raanDot;
  const rX = orbitRates({ incDeg: liftInc, altKm: (A.parkingAltKm + orbit.altKm) / 2 }).raanDot;
  const nodeGap = Math.abs((rP - rT) * waitMin + (rX - rT) * hm.halfMin);
  const trim = circVel(orbit.altKm) * nodeGap * Math.sin(orbit.incDeg * D2R);
  const arrive = insert + waitMin + hm.halfMin + A.dockingMin;
  const dv = { ascent: Math.round(ascent), plane: Math.round(plane), transfer: Math.round(hm.dv), docking: Math.round(A.dockingDv + trim) };
  dv.total = dv.ascent + dv.plane + dv.transfer + dv.docking;
  return {
    launch, open: launch - A.halfWidthMin, close: launch + A.halfWidthMin, insert, arrive, waitMin,
    flightMin: arrive - launch, pass: g.pass, azimuthDeg: Math.round(g.azimuth / D2R * 10) / 10, dv, provider: providerId,
  };
}

/** The landing search shared by both providers: passes from passTimesFor(g, from, to), ship at shipArgLat(orbit, t). */
export function landingAt(site, orbit, from, passTimesFor, shipArgLat) {
  // Come down on a pass of the site under the ship's plane (or its closest approach) at which the craft, after
  // leaving the ship, can be at the right place round the orbit. A craft can drop into a lower orbit to phase,
  // as on the way up: it waits until it is ENTRY_ARC short of the site, then the entry takes entryMin.
  const A = STUB_ALLOWANCES, entryArc = 30 * D2R;
  const nT = orbitRates(orbit).uDot, nP = orbitRates({ incDeg: orbit.incDeg, altKm: A.parkingAltKm }).uDot;
  let best = Infinity;
  for (const g of passGeometry(site, orbit)) {
    for (const t of passTimesFor(g, from + A.entryMin, from + 4 * 1440)) {
      // where the craft must be at deorbit, and how long it takes to get there from the ship by phasing
      const want = wrap(g.u - entryArc), have = shipArgLat(orbit, t - A.entryMin);
      const ahead = wrap(have - want);                       // ship-orbit position is this far past the target
      const phaseMin = ahead < 1e-6 ? 0 : (TAU - ahead) / Math.max(1e-9, nP - nT);
      if (from + phaseMin <= t - A.entryMin) { best = Math.min(best, t); break; }
    }
  }
  return { deorbit: best - A.entryMin, touchdown: best };
}

export function createStubProvider() {
  return {
    id: 'stub-j2',
    label: 'Stub windows: two-body orbits, rotating Earth, J2 node drift. No Interloper, Moon or Sun pull yet; those come from the n-body engine.',
    isStub: true,
    windows({ site, orbit, from, to, dvMax = Infinity }) {
      const out = [];
      for (const g of passGeometry(site, orbit)) {
        for (const t of passTimes(site, orbit, g.angle, from, to)) {
          const w = windowAt(site, orbit, g, t);
          if (w.dv.total <= dvMax) out.push(w);
        }
      }
      return out.sort((a, b) => a.launch - b.launch);
    },
    landing({ site, orbit, from }) {
      return landingAt(site, orbit, from, (g, a, b) => passTimes(site, orbit, g.angle, a, b), argLatAt);
    },
    state(orbit, t) {
      const raan = raanAt(orbit, t);
      let lon = (raan - gmstRad(t)) / D2R; lon = ((lon + 540) % 360) - 180;
      return { raanDeg: raan / D2R, argLatDeg: argLatAt(orbit, t) / D2R, nodeLonDeg: lon };
    },
  };
}
