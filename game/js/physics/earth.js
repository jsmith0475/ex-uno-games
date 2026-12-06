// The Earth as the game needs it: size, spin, where a place on the ground is in space, and the pull on a ship.
// Game frame: Y up, ecliptic (x, y, z) -> (x, z, -y). Geocentric positions in metres.
import { rotateAbout, qMul, qAxisAngle, qRot, deg } from './vec.js';
import { GM } from './solar.js';
import { tToJd } from './solar_constants.js';

export const R_EARTH = 6371000;                 // mean radius, m (the game's Earth is a sphere)
export const R_MOON = 1737400;
export const R_SUN = 695700000;
export const GM_EARTH = GM.earth, GM_MOON = GM.moon, GM_SUN = GM.sun;
export const OBLIQUITY = 23.4392911 * deg;      // J2000 mean obliquity
export const EARTH_SPIN = 7.2921150e-5;         // rad/s, sidereal

/** Greenwich sidereal angle (radians) at game time t. TDB is used as UT (about a minute apart; ignored). */
export function gmst(t) {
  const d = tToJd(t) - 2451545.0;
  const th = (280.46061837 + 360.98564736629 * d) % 360;
  return (th < 0 ? th + 360 : th) * deg;
}

/** Orientation of the Earth: turns Earth-fixed vectors (Y = north pole, X = longitude 0) into the game frame. */
export function earthQuat(t) {
  return qMul(qAxisAngle([1, 0, 0], -OBLIQUITY), qAxisAngle([0, 1, 0], gmst(t)));
}

/** Earth-fixed unit vector of a latitude and east longitude (degrees). */
export function fixedDir(latDeg, lonDeg) {
  const p = latDeg * deg, l = lonDeg * deg;
  return [Math.cos(p) * Math.cos(l), Math.sin(p), -Math.cos(p) * Math.sin(l)];
}

/** Unit direction, in the game frame, of a place on the ground at time t. */
export function siteDir(latDeg, lonDeg, t) { return qRot(earthQuat(t), fixedDir(latDeg, lonDeg)); }

/** The Earth's spin axis in the game frame. */
export function poleDir() { return rotateAbout([0, 1, 0], [1, 0, 0], -OBLIQUITY); }

/** Latitude and east longitude (degrees) under a geocentric game-frame position at time t. */
export function latLonOf(pos, t) {
  const q = earthQuat(t), f = qRot([-q[0], -q[1], -q[2], q[3]], pos);
  const r = Math.hypot(f[0], f[1], f[2]);
  return { lat: Math.asin(f[1] / r) / deg, lon: Math.atan2(-f[2], f[0]) / deg, alt: r - R_EARTH };
}

/**
 * Gravity on a ship at geocentric position r: the Earth as a point mass, plus the Moon and the Sun as third bodies
 * (their pull on the ship minus their pull on the Earth). moon and sun are geocentric positions. Returns m/s^2.
 */
export function gravityAt(r, moon, sun) {
  const d = Math.hypot(r[0], r[1], r[2]), k = -GM_EARTH / (d * d * d);
  const a = [r[0] * k, r[1] * k, r[2] * k];
  third(a, r, moon, GM_MOON);
  third(a, r, sun, GM_SUN);
  return a;
}
function third(a, r, b, gm) {
  if (!b) return;
  const dx = b[0] - r[0], dy = b[1] - r[1], dz = b[2] - r[2];
  const d = Math.hypot(dx, dy, dz), db = Math.hypot(b[0], b[1], b[2]);
  const k1 = gm / (d * d * d), k2 = gm / (db * db * db);
  a[0] += dx * k1 - b[0] * k2; a[1] += dy * k1 - b[1] * k2; a[2] += dz * k1 - b[2] * k2;
}
