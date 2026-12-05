// The Noah Protocol: the N-BODY rendezvous provider. Same contract as core/rendezvous.js (read its header).
//
// What changes from the stub: WHERE THE FLEET SHIP IS. Each fleet orbit was propagated numerically (RK4, Earth point
// mass + J2, the Moon and the Sun as third bodies at positions from an n-body bake of the real Solar System started
// from JPL Horizons states on 1 Jan 2097) by tools/make_nbody_table.mjs, and its mean node, inclination and argument
// of latitude are stored in core/nbody_table.js as offsets from the stub's analytic secular-J2 elements, every 6 h
// from 1 Jan to 14 Aug 2097. Here they are read back by cubic interpolation. Launch times are solved against the
// propagated plane (Newton from the analytic guess), and the lift's phasing aims at the propagated ship.
// What does NOT change: the lift itself. Ascent loss, parking orbit, phasing wait, Hohmann transfer and docking trim
// are the stub's stated allowances (core/rendezvous.js windowAt), shared code.
// Not modelled: drag, J3 and higher, solar pressure, a flown ascent, and the Interloper (about 20 AU away in 2097;
// its tidal pull on low orbit is ~2e-7 of the Moon's, so it moves nothing here: see docs/WAITS_ON_ENGINE.md).
// An orbit with no table entry (a different altitude or inclination, e.g. after a scripted shift in the console)
// falls back to the stub's analytic elements, and its windows say provider 'stub-j2'. An orbit re-anchored on a
// tabled altitude and inclination (new node or epoch) gets the tabled perturbation from its epoch on: exact for the
// fleet orbits as they start, an approximation (the lunisolar part depends weakly on the node) otherwise.
import { NB_TABLE } from './nbody_table.js';
import { raanAt, argLatAt, passGeometry, passTimes, siteAngleRate, windowAt, landingAt } from './rendezvous.js';
import { gmstRad } from './time.js';

const NB_D2R = Math.PI / 180, NB_TAU = 2 * Math.PI;
const nbWrap = a => ((a % NB_TAU) + NB_TAU) % NB_TAU;
const nbWrapPi = a => a - NB_TAU * Math.round(a / NB_TAU);

/** Decode the table: integer differences of unitDeg -> Float64Array of radians. */
function nbDecode(list, unit) {
  const out = new Float64Array(list.length);
  let acc = 0;
  for (let i = 0; i < list.length; i++) { acc += list[i]; out[i] = acc * unit * NB_D2R; }
  return out;
}

/** Cubic (Catmull-Rom) read-back of a uniformly sampled series; held constant outside the table. */
function nbInterp(ys, t0, step, t) {
  const n = ys.length, x = (t - t0) / step;
  if (x <= 0) return ys[0];
  if (x >= n - 1) return ys[n - 1];
  const k = Math.floor(x), s = x - k;
  const p0 = ys[Math.max(0, k - 1)], p1 = ys[k], p2 = ys[k + 1], p3 = ys[Math.min(n - 1, k + 2)];
  return p1 + 0.5 * s * (p2 - p0 + s * (2 * p0 - 5 * p1 + 4 * p2 - p3 + s * (3 * (p1 - p2) + p3 - p0)));
}

export const NBODY_LABEL = 'Windows from numerical propagation: each fleet ship\'s orbit is integrated with Earth\'s J2 and ' +
  'the real Moon and Sun (JPL Horizons, 2097); the lift itself uses stated allowances, not a flown ascent. Not modelled: ' +
  'drag, higher gravity terms, the Interloper (its pull on low orbit in 2097 is negligible).';

export function createNbodyProvider({ table = NB_TABLE } = {}) {
  const entries = table.orbits.map(o => {
    const e = {
      id: o.id, incDeg: o.incDeg, raanDeg: o.raanDeg, altKm: o.altKm,
      dRaan: nbDecode(o.dRaan, table.unitDeg), dInc: nbDecode(o.dInc, table.unitDeg), dU: nbDecode(o.dU, table.unitDeg),
    };
    let worst = 0;
    for (const v of e.dRaan) worst = Math.max(worst, Math.abs(v));
    e.marginMin = 2 * worst / (NB_TAU / 1440) + 30;   // how far a crossing can move from the analytic guess, with room
    return e;
  });
  const t0 = table.t0, step = table.stepMin;
  const find = orbit => entries.find(e => Math.abs(e.incDeg - orbit.incDeg) < 1e-9 && Math.abs(e.altKm - orbit.altKm) < 1e-9) || null;
  const d = (e, key, orbit, t) => nbInterp(e[key], t0, step, t) - nbInterp(e[key], t0, step, orbit.epochMin || 0);

  // The propagated mean elements of any orbit (rad). exact: the orbit is a tabled fleet orbit as it starts.
  function elements(orbit, t) {
    const e = find(orbit);
    const raan = raanAt(orbit, t), u = argLatAt(orbit, t), inc = orbit.incDeg * NB_D2R;
    if (!e) return { raan, u, inc, propagated: false, exact: false };
    return {
      raan: nbWrap(raan + d(e, 'dRaan', orbit, t)), u: nbWrap(u + d(e, 'dU', orbit, t)), inc: inc + d(e, 'dInc', orbit, t),
      propagated: true, exact: !(orbit.epochMin || 0) && Math.abs(orbit.raanDeg - e.raanDeg) < 1e-9,
    };
  }
  const shipU = orbit => (_, t) => elements(orbit, t).u;

  // Launch times for pass `g` in [from, to): the analytic times, then Newton on the propagated plane.
  function crossings(site, orbit, g, from, to) {
    const e = find(orbit);
    if (!e) return passTimes(site, orbit, g.angle, from, to).map(t => ({ t, g, orbit }));
    const rate = siteAngleRate(orbit), out = [];
    for (let t of passTimes(site, orbit, g.angle, from - e.marginMin, to + e.marginMin)) {
      let gk = g, el;
      for (let it = 0; it < 6; it++) {
        el = elements(orbit, t);
        const geo = passGeometry(site, { incDeg: el.inc / NB_D2R });
        gk = geo.find(x => x.pass === g.pass) || g;
        const f = nbWrapPi(site.lon * NB_D2R + gmstRad(t) - el.raan - gk.angle);
        t -= f / rate;
        if (Math.abs(f / rate) < 1e-7) break;
      }
      if (t >= from && t < to) out.push({ t, g: gk, orbit: { ...orbit, incDeg: el.inc / NB_D2R } });
    }
    return out;
  }

  return {
    id: 'nbody',
    label: NBODY_LABEL,
    isStub: false,
    windows({ site, orbit, from, to, dvMax = Infinity }) {
      const pid = find(orbit) ? 'nbody' : 'stub-j2', out = [];
      for (const g of passGeometry(site, orbit)) {
        for (const c of crossings(site, orbit, g, from, to)) {
          const w = windowAt(site, c.orbit, c.g, c.t, shipU(orbit), pid);
          if (w.dv.total <= dvMax) out.push(w);
        }
      }
      return out.sort((a, b) => a.launch - b.launch);
    },
    landing({ site, orbit, from }) {
      return landingAt(site, orbit, from, (g, a, b) => crossings(site, orbit, g, a, b).map(c => c.t), shipU(orbit));
    },
    state(orbit, t) {
      const el = elements(orbit, t);
      let lon = (el.raan - gmstRad(t)) / NB_D2R; lon = ((lon + 540) % 360) - 180;
      return { raanDeg: el.raan / NB_D2R, argLatDeg: el.u / NB_D2R, nodeLonDeg: lon };
    },
    /** Not part of the contract: the propagated mean elements (rad), for checks and the map. */
    elements,
    table: { stepMin: step, count: table.count, orbits: entries.map(e => e.id), moonCheckKm: table.moonCheckKm },
  };
}
