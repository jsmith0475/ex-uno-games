// The Noah Protocol, dossier desk: the optional flying moment. Pure physics, no DOM.
//
// The last few hundred metres of a lift's approach to its fleet ship, flown in the ship's local frame. The relative
// motion is real: the Clohessy-Wiltshire (Hill) equations for a target in a circular orbit, in-plane part only.
//   x  radial, metres, positive away from Earth ("up")
//   y  along-track, metres, positive in the ship's direction of flight (prograde)
//   x'' =  3 n^2 x + 2 n y' + ax
//   y'' = -2 n x'           + ay
// n is the ship's mean motion, sqrt(mu / a^3), from its orbit's altitude. Between burns the state is moved with the
// closed-form solution, so a coast is exact; a burn is an impulse applied at the start of each short sub-step.
// The docking port is at the origin and faces backwards: the lift comes in from behind (y < 0) along the V-bar.
//
// Craft performance (thrust, fuel), the start of the approach, the time rate and the docking tolerances are demo
// defaults in FL_RULES, not real figures for any craft.
//
//   flMeanMotion(altKm)                  -> n, rad/s
//   flPropagate(st, n, dt)               -> { x, y, vx, vy }   closed-form coast
//   flNewApproach({ altKm, u })          -> state             u in [0,1) varies the start (seeded by the desk)
//   flBurn(s, dvx, dvy)                  -> state             an impulse, limited by the fuel left
//   flStep(s, dt, cmd)                   -> state             cmd = { x, y } each -1, 0 or 1 (radial, along-track)
//   flPilot(s)                           -> cmd               a scripted careful pilot (tests and the test hook)
//   flRange(s) / flClosing(s)
//   flResult(s)                          -> { outcome, reason, speed, offset, lateral, fuelUsed, t } for the desk

export const FL_MU = 3.986004418e14;     // m^3/s^2, Earth
export const FL_RE = 6378137;            // m, Earth's equatorial radius
// Demo defaults, every one of them a tuning number and not a figure for a real craft.
export const FL_RULES = Object.freeze({
  warp: 8,              // simulated seconds per real second on the page
  accel: 0.08,          // m/s^2 from the RCS thrusters, per axis
  fuel: 6,              // m/s of delta-v the pilot may spend; the rest is kept for guidance
  startRange: 300,      // m behind the port when guidance hands over
  startOffset: 35,      // m radial offset at hand-over, above or below (seeded)
  startClosing: 0.5,    // m/s closing at hand-over
  maxClosing: 0.25,     // m/s: faster than this at contact is a hard contact
  maxOffset: 1.0,       // m: the docking port's alignment tolerance, radial
  maxLateral: 0.15,     // m/s radial speed allowed at contact
  captureM: 6,          // m: crossing the port's plane within this of the axis is contact; further out is a miss
  driftM: 900,          // m: further than this from the ship and the approach is lost
  passM: 25,            // m past the port without contact and the approach is lost
  timeLimit: 720,       // s of simulated time in the approach window (90 s on the page at 8x)
  subStep: 0.25,        // s, integration sub-step for burns and contact checks
});

export function flMeanMotion(altKm) {
  const a = FL_RE + altKm * 1000;
  return Math.sqrt(FL_MU / (a * a * a));
}

/** Closed-form Clohessy-Wiltshire coast (in-plane) over dt seconds. */
export function flPropagate(st, n, dt) {
  const { x, y, vx, vy } = st;
  const nt = n * dt, s = Math.sin(nt), c = Math.cos(nt);
  return {
    x: (4 - 3 * c) * x + (s / n) * vx + (2 / n) * (1 - c) * vy,
    y: 6 * (s - nt) * x + y + (2 / n) * (c - 1) * vx + (1 / n) * (4 * s - 3 * nt) * vy,
    vx: 3 * n * s * x + c * vx + 2 * s * vy,
    vy: 6 * n * (c - 1) * x - 2 * s * vx + (4 * c - 3) * vy,
  };
}

export function flNewApproach({ altKm, u = 0.5 }) {
  const R = FL_RULES;
  const above = u < 0.5, k = (u * 2) % 1;            // which side, and how far
  return {
    altKm, n: flMeanMotion(altKm), t: 0,
    x: (above ? 1 : -1) * R.startOffset * (0.7 + 0.6 * k), y: -R.startRange * (0.9 + 0.2 * k),
    vx: 0, vy: R.startClosing,
    fuel: R.fuel, fuelUsed: 0, thrusting: { x: 0, y: 0 },
    done: false, outcome: null, reason: null, contact: null,
  };
}

export const flRange = s => Math.hypot(s.x, s.y);
/** Closing speed, m/s: positive when the range is shrinking. */
export function flClosing(s) {
  const r = flRange(s);
  return r > 1e-9 ? -(s.x * s.vx + s.y * s.vy) / r : 0;
}

/** An impulse of (dvx, dvy) m/s, scaled down to the fuel left. */
export function flBurn(s, dvx, dvy) {
  const want = Math.hypot(dvx, dvy);
  if (!want || s.done) return s;
  const k = Math.min(1, s.fuel / want), used = want * k;
  return { ...s, vx: s.vx + dvx * k, vy: s.vy + dvy * k, fuel: Math.max(0, s.fuel - used), fuelUsed: s.fuelUsed + used };
}

function flEnd(s, outcome, reason, contact) { return { ...s, done: true, outcome, reason, contact: contact || null }; }

/** Advance the approach dt simulated seconds with the thrusters held as cmd ({ x, y }, each -1, 0 or 1). */
export function flStep(s, dt, cmd = { x: 0, y: 0 }) {
  const R = FL_RULES;
  const cx = Math.sign(cmd.x || 0), cy = Math.sign(cmd.y || 0);
  let cur = { ...s, thrusting: { x: cx, y: cy } };
  let left = dt;
  while (left > 1e-9 && !cur.done) {
    const h = Math.min(R.subStep, left); left -= h;
    if (cx || cy) {
      if (cur.fuel <= 1e-9) return flEnd(cur, 'failed', 'fuel');
      cur = flBurn(cur, cx * R.accel * h, cy * R.accel * h);
    }
    const before = cur;
    const nx = flPropagate(cur, cur.n, h);
    cur = { ...cur, ...nx, t: cur.t + h };
    // Crossing the port's plane (y = 0, coming from behind): contact if close to the axis, a miss if not.
    if (before.y < 0 && cur.y >= 0) {
      const f = before.y / (before.y - cur.y);
      const at = { x: before.x + f * (cur.x - before.x), vx: before.vx + f * (cur.vx - before.vx), vy: before.vy + f * (cur.vy - before.vy) };
      if (Math.abs(at.x) <= R.captureM) {
        const contact = { speed: at.vy, offset: Math.abs(at.x), lateral: Math.abs(at.vx) };
        const ok = contact.speed <= R.maxClosing && contact.offset <= R.maxOffset && contact.lateral <= R.maxLateral;
        return flEnd({ ...cur, x: at.x, y: 0, vx: at.vx, vy: at.vy, t: before.t + f * h }, ok ? 'docked' : 'failed',
          ok ? null : contact.speed > R.maxClosing ? 'fast' : 'misaligned', contact);
      }
    }
    if (cur.fuel <= 1e-9 && (cx || cy)) return flEnd(cur, 'failed', 'fuel');
    if (flRange(cur) > R.driftM || cur.y > R.passM) return flEnd(cur, 'failed', 'drift');
    if (cur.t >= R.timeLimit) return flEnd(cur, 'failed', 'time');
  }
  return cur;
}

/** A scripted careful pilot: close at a speed that falls with the range, hold the radial offset at zero. */
export function flPilot(s) {
  const range = -s.y;
  const wantVy = Math.max(0.12, Math.min(1.5, 0.1 * Math.sqrt(Math.max(0, range))));
  const wantVx = Math.max(-0.4, Math.min(0.4, -0.03 * s.x));
  const db = 0.02;
  return {
    x: s.vx < wantVx - db ? 1 : s.vx > wantVx + db ? -1 : 0,
    y: s.vy < wantVy - db ? 1 : s.vy > wantVy + db ? -1 : 0,
  };
}

/** What the desk needs to know, JSON-safe. */
export function flResult(s) {
  const c = s.contact || {};
  const r1 = v => Math.round(v * 100) / 100;
  return {
    outcome: s.done ? s.outcome : 'guidance', reason: s.done ? s.reason : null,
    speed: c.speed != null ? r1(c.speed) : null, offset: c.offset != null ? r1(c.offset) : null, lateral: c.lateral != null ? r1(c.lateral) : null,
    fuelUsed: r1(s.fuelUsed), t: Math.round(s.t),
  };
}

export const FL_REASONS = Object.freeze({
  fuel: 'Out of fuel. The rest is guidance\'s reserve.',
  fast: 'Too fast at contact. The capture latches did not hold.',
  misaligned: 'Off the axis at contact. The port would not seal.',
  drift: 'Drifted too far from the ship.',
  time: 'Out of time on this pass.',
});
