// The real Solar System for a mission date: Sun, planets and Moon from the JPL Horizons states baked into
// data/horizons_2089.js, carried forward with the n-body integrator (nbody.js). Frame: the game frame, Y up
// (ecliptic x, y, z -> x, z, -y), metres and seconds; time t is seconds of TDB since 2089-01-01.
import { NBody } from './nbody.js';
import { HORIZONS } from '../data/horizons_2089.js';
import { jdToT, dateToT, DAY } from './solar_constants.js';

export const BODY_IDS = ['sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
const HZ_KEY = { sun: 'sun', mercury: 'mercury', venus: 'venus', earth: 'earth', moon: 'moon', mars: 'mars_bary',
  jupiter: 'jupiter_bary', saturn: 'saturn_bary', uranus: 'uranus_bary', neptune: 'neptune_bary', pluto: 'pluto_bary' };
// GM in km^3/s^2, DE440 (ssd.jpl.nasa.gov/astro_par.html); mars..pluto are the system barycentres.
const GM_KM3 = { sun: 132712440041.279419, mercury: 22031.868551, venus: 324858.592, earth: 398600.435507,
  moon: 4902.800118, mars: 42828.375816, jupiter: 126712764.1, saturn: 37940584.8418, uranus: 5794556.4,
  neptune: 6836527.10058, pluto: 975.5 };
export const GM = Object.fromEntries(Object.entries(GM_KM3).map(([k, v]) => [k, v * 1e9]));
export const I_SUN = 0, I_EARTH = 3, I_MOON = 4;

/** The Horizons row at or before game time t (index into HORIZONS.jd). */
export function rowBefore(t) {
  let k = 0;
  for (let i = 0; i < HORIZONS.jd.length; i++) if (jdToT(HORIZONS.jd[i]) <= t) k = i;
  return k;
}

/** n-body system at Horizons row k (game frame, barycentre of the model at rest at the origin). */
export function systemAtRow(k) {
  const n = BODY_IDS.length;
  const gms = Float64Array.from(BODY_IDS, id => GM[id]);
  const raw = new Float64Array(6 * n);
  BODY_IDS.forEach((id, i) => {
    const r = HORIZONS.bodies[HZ_KEY[id]].rows[k];
    const o = 6 * i;
    // km, km/s, ecliptic -> m, m/s, game frame
    raw[o] = r[1] * 1e3; raw[o + 1] = r[3] * 1e3; raw[o + 2] = -r[2] * 1e3;
    raw[o + 3] = r[4] * 1e3; raw[o + 4] = r[6] * 1e3; raw[o + 5] = -r[5] * 1e3;
  });
  return new NBody(gms, NBody.toBarycentric(gms, raw), jdToT(HORIZONS.jd[k]));
}

/** The system carried to `date` ('YYYY-MM-DDTHH:MM:SS', TDB) or to a game time in seconds. */
export function systemAt(date, h = 600) {
  const t = typeof date === 'number' ? date : dateToT(date);
  const nb = systemAtRow(rowBefore(t));
  nb.advance(t, h);
  return nb;
}

/** Position of body j relative to body i, metres. */
export function relPos(nb, j, i = I_EARTH) {
  const s = nb.state;
  return [s[6 * j] - s[6 * i], s[6 * j + 1] - s[6 * i + 1], s[6 * j + 2] - s[6 * i + 2]];
}
export { dateToT, DAY };
