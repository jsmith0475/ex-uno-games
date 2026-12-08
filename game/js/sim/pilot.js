// Flying: turns what a pilot asks for (a person at the keys, the crew's helm assist, or a raider's own pilot)
// into drive acceleration and turn rates. Two kinds of craft: the heavy capital ship and the small craft.
import { add, sub, scale, addScaled, len, norm, dot, cross, clamp, qRot, qRotInv, FWD, anyPerp } from '../physics/vec.js';

// ------------------------------------------------------------------------------------------ turning
/** Move the craft's turn rate toward `rates` (body frame, rad/s), limited by how fast it can change its spin. */
export function turnToward(e, rates, dt) {
  const a = e.spec.angAcc * dt, m = e.spec.maxRate;
  for (let k = 0; k < 3; k++) {
    const want = clamp(rates[k], -m, m);
    e.w[k] += clamp(want - e.w[k], -a, a);
  }
}

/** Body-frame turn rates that swing the nose toward world direction `dir`, and stop there. */
export function ratesToFace(e, dir, gain = 3) {
  const d = qRotInv(e.q, norm(dir));
  let ax = cross(FWD, d);
  const s = len(ax), ang = Math.atan2(s, -d[2]);
  ax = s > 1e-6 ? scale(ax, 1 / s) : [0, 1, 0];
  const rate = Math.min(e.spec.maxRate, ang * gain, Math.sqrt(2 * e.spec.angAcc * 0.6 * ang));
  return scale(ax, rate);
}

/** Angle (radians) between the craft's nose and a world direction. */
export function noseError(e, dir) {
  return Math.acos(clamp(dot(qRot(e.q, FWD), norm(dir)), -1, 1));
}

/** Player stick (each -1..1; pitch + = nose up, yaw + = nose right, roll + = roll right) -> body rates. */
export function stickRates(e, pitch, yaw, roll) {
  const m = e.spec.maxRate;
  return [pitch * m, -yaw * m, -roll * m * 1.3];
}

// ------------------------------------------------------------------------------------------ where to go
/**
 * The velocity (relative to the goal) that closes on a goal `rel` metres away and can still stop there:
 * fast when far, slowing on a curve the drive can hold.
 */
export function closingVelocity(rel, vmax, brakeAcc, standoff = 0) {
  const d = len(rel) - standoff;
  if (d <= 0) return scale(norm(rel), Math.max(d, -20) * 0.3);
  const sp = Math.min(vmax, Math.sqrt(2 * brakeAcc * d), d * 0.35 + 0.5);
  return scale(norm(rel), sp);
}

// ------------------------------------------------------------------------------------------ small craft
/** Drive a small craft toward world velocity `vWant`: each thruster set does what it can. */
export function smallCraftDrive(e, vWant, response = 0.6) {
  const s = e.spec;
  const b = qRotInv(e.q, scale(sub(vWant, e.vel), 1 / response));
  b[0] = clamp(b[0], -s.latAcc, s.latAcc);
  b[1] = clamp(b[1], -s.latAcc, s.latAcc);
  b[2] = clamp(b[2], -s.fwdAcc, s.revAcc);          // -z is forward
  e.acc = qRot(e.q, b);
  e.throttle = clamp(-b[2] / s.fwdAcc, 0, 1);
}

/** Drive a small craft straight from the keys, no assist: pure momentum. thrust, strafeX, strafeY are -1..1. */
export function smallCraftManual(e, thrust, strafeX, strafeY) {
  const s = e.spec;
  const b = [strafeX * s.latAcc, strafeY * s.latAcc, thrust >= 0 ? -thrust * s.fwdAcc : -thrust * s.revAcc];
  e.acc = qRot(e.q, b);
  e.throttle = clamp(thrust, 0, 1);
}

/** Where to aim so a shot at `speed` meets a target: its place when the shot arrives. */
export function leadPoint(me, target, speed) {
  const rel = sub(target.pos, me.pos), rv = sub(target.vel, me.vel);
  // solve |rel + rv t| = speed t
  const a = dot(rv, rv) - speed * speed, b = 2 * dot(rel, rv), c = dot(rel, rel);
  let t = 0;
  const disc = b * b - 4 * a * c;
  if (Math.abs(a) < 1e-9) t = Math.abs(b) > 1e-9 ? -c / b : 0; else if (disc >= 0) { const t1 = (-b - Math.sqrt(disc)) / (2 * a); const t2 = (-b + Math.sqrt(disc)) / (2 * a); t = Math.min(t1 > 0 ? t1 : Infinity, t2 > 0 ? t2 : Infinity); }
  if (!isFinite(t) || t < 0) t = len(rel) / speed;
  return addScaled(target.pos, rv, t);
}

/** Try to fire the craft's gun along its nose. Returns true if a shot left. */
export function tryFire(world, e, dt, rng) {
  if (e.gunCool > 0) return false;
  const g = e.spec.gun;
  e.gunCool = 1 / g.rate;
  let dir = qRot(e.q, FWD);
  if (g.spread > 0) {
    const p = anyPerp(dir), q = cross(dir, p), a = rng() * 2 * Math.PI, r = Math.sqrt(rng()) * g.spread;
    dir = norm(add(dir, add(scale(p, Math.cos(a) * r), scale(q, Math.sin(a) * r))));
  }
  e.gunSide = -(e.gunSide || 1);
  const muzzle = add(e.pos, qRot(e.q, [e.gunSide * e.spec.length * 0.18, -e.spec.length * 0.05, -e.spec.length * 0.5]));
  world.fire(e, dir, g, muzzle);
  return true;
}

// ------------------------------------------------------------------------------------------ capital ship
/**
 * The helm's way of taking a capital ship to a goal (position and velocity, e.g. a point holding station by a
 * terminal) and stopping there. Far away it points the main drive along the push it needs, burns, flips and
 * brakes. Close in it holds with thrusters. Sets e.acc, e.w, e.throttle; returns { range, closing, burning }.
 */
export function helmGoTo(e, goalPos, goalVel, dt, faceWhenHolding) {
  const s = e.spec;
  const rel = sub(goalPos, e.pos), v = sub(e.vel, goalVel), range = len(rel);
  const vWant = closingVelocity(rel, 2500, s.mainAcc * 0.62);
  const need = scale(sub(vWant, v), 1 / 4);                 // acceleration that would fix the velocity in ~4 s
  const needLen = len(need);
  let acc = [0, 0, 0], throttle = 0, face;
  if (needLen > s.rcsAcc * 0.9 && (range > 400 || len(v) > 8)) {
    face = need;
    const err = noseError(e, need);
    if (err < 0.12) { throttle = clamp(needLen / s.mainAcc, 0, 1); acc = scale(qRot(e.q, FWD), throttle * s.mainAcc); }
    // thrusters help with the part the nose is not yet lined up for
    const side = sub(need, scale(qRot(e.q, FWD), dot(need, qRot(e.q, FWD))));
    acc = add(acc, scale(norm(side), Math.min(len(side), s.rcsAcc)));
  } else {
    face = faceWhenHolding || goalVel;
    acc = scale(norm(need), Math.min(needLen, s.rcsAcc));
  }
  turnToward(e, ratesToFace(e, face, 1.2), dt);
  e.acc = acc; e.throttle = throttle;
  return { range, closing: dot(v, norm(rel)), burning: throttle > 0.05 };
}

/** A capital ship flown from the keys: stick turns it, throttle drives the main engine along the nose. */
export function capitalManual(e, stick, throttle, dt, faceDir) {
  if (faceDir) turnToward(e, ratesToFace(e, faceDir, 1.2), dt);
  else turnToward(e, stickRates(e, stick.pitch, stick.yaw, stick.roll), dt);
  e.throttle = clamp(throttle, 0, 1);
  e.acc = scale(qRot(e.q, FWD), e.throttle * e.spec.mainAcc);
}
