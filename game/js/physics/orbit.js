// The shape of an orbit from a position and a velocity (two-body, about the Earth): used to draw the orbit line
// and to show the high and low points. The ships themselves are moved by gravityAt(), not by this.
import { cross, dot, len, scale, sub, norm, add } from './vec.js';
import { GM_EARTH, R_EARTH } from './earth.js';

/** Osculating elements of geocentric state (r, v). */
export function elements(r, v, mu = GM_EARTH) {
  const h = cross(r, v), rl = len(r), v2 = dot(v, v);
  const eVec = sub(scale(cross(v, h), 1 / mu), scale(r, 1 / rl));
  const e = len(eVec), energy = v2 / 2 - mu / rl, a = -mu / (2 * energy);
  const p = dot(h, h) / mu;
  const w = norm(h);
  const pHat = e > 1e-8 ? scale(eVec, 1 / e) : norm(r);
  const qHat = cross(w, pHat);
  return { a, e, p, h, pHat, qHat, w, period: a > 0 ? 2 * Math.PI * Math.sqrt(a * a * a / mu) : Infinity,
    periAlt: p / (1 + e) - R_EARTH, apoAlt: e < 1 ? p / (1 - e) - R_EARTH : Infinity };
}

/** n points round the orbit (closed orbits), geocentric. */
export function orbitPoints(el, n = 180) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const nu = i / n * 2 * Math.PI, r = el.p / (1 + el.e * Math.cos(nu));
    pts.push(add(scale(el.pHat, r * Math.cos(nu)), scale(el.qHat, r * Math.sin(nu))));
  }
  return pts;
}

/** Speed of a circular orbit at radius r. */
export const circularSpeed = (r, mu = GM_EARTH) => Math.sqrt(mu / r);
