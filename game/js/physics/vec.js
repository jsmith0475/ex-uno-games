// Small 3-vector and quaternion helpers on plain arrays. No dependencies, so the whole simulation runs in Node.
// Vectors are [x, y, z]; quaternions are [x, y, z, w]. Ships point along -Z with +Y up (the three.js convention).
export const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const addScaled = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = a => { const l = len(a); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; };
export const lerp = (a, b, s) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s];
export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
/** Shorten a vector to at most `m` long. */
export const clampLen = (a, m) => { const l = len(a); return l > m ? scale(a, m / l) : a; };
/** A unit vector perpendicular to `a` (any one). */
export function anyPerp(a) {
  const b = Math.abs(a[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
  return norm(cross(a, b));
}
/** Rotate `v` about unit `axis` by `ang` radians (Rodrigues). */
export function rotateAbout(v, axis, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), d = dot(axis, v), x = cross(axis, v);
  return [v[0] * c + x[0] * s + axis[0] * d * (1 - c), v[1] * c + x[1] * s + axis[1] * d * (1 - c), v[2] * c + x[2] * s + axis[2] * d * (1 - c)];
}
/** Spherical interpolation between two unit vectors. */
export function slerpDir(a, b, s) {
  const d = clamp(dot(a, b), -1, 1), th = Math.acos(d);
  if (th < 1e-9) return a.slice();
  const k = 1 / Math.sin(th), wa = Math.sin((1 - s) * th) * k, wb = Math.sin(s * th) * k;
  return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
}

// ------------------------------------------------------------------------------------------ quaternions
export const qIdent = () => [0, 0, 0, 1];
export function qMul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
export const qConj = q => [-q[0], -q[1], -q[2], q[3]];
export function qNorm(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; }
export function qAxisAngle(axis, ang) { const s = Math.sin(ang / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(ang / 2)]; }
/** Rotate a vector from the body frame to the world frame. */
export function qRot(q, v) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
/** Rotate a vector from the world frame to the body frame. */
export const qRotInv = (q, v) => qRot(qConj(q), v);
/** Orientation whose -Z looks along `fwd` and whose +Y is as near `up` as it can be. */
export function qLook(fwd, up = [0, 1, 0]) {
  const f = norm(fwd);
  let r = cross(f, up);
  if (len(r) < 1e-6) r = anyPerp(f); else r = norm(r);
  const u = cross(r, f);
  // rotation matrix columns: right, up, -fwd
  const m00 = r[0], m10 = r[1], m20 = r[2], m01 = u[0], m11 = u[1], m21 = u[2], m02 = -f[0], m12 = -f[1], m22 = -f[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]; }
  return qNorm(q);
}
/** Advance orientation `q` by body-frame angular velocity `w` (rad/s) for `dt`. */
export function qIntegrate(q, w, dt) {
  const a = len(w) * dt;
  if (a < 1e-12) return q;
  return qNorm(qMul(q, qAxisAngle(norm(w), a)));
}
export const FWD = [0, 0, -1], UP = [0, 1, 0], RIGHT = [1, 0, 0];
export const deg = Math.PI / 180;
