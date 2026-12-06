// The Noah Protocol: the optional flying moment (desk/core/flight.js physics, and the desk rules around it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { flMeanMotion, flPropagate, flNewApproach, flBurn, flStep, flPilot, flResult, flRange, flClosing, FL_RULES } from '../../desk/core/flight.js';
import { newDesk, advance, decide, answerCard, pending, seatsOf, loadDesk, resolveApproach, flOffer, deskReport, FL_DESK } from '../../desk/core/desk.js';
import { createStubProvider } from '../../core/rendezvous.js';
import { MIN_PER_DAY } from '../../core/time.js';

const prov = createStubProvider();
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

// The CW equations integrated numerically (RK4, small steps), to check the closed form against.
function cwRK4(st, n, dt, h = 0.05) {
  const f = s => ({ x: s.vx, y: s.vy, vx: 3 * n * n * s.x + 2 * n * s.vy, vy: -2 * n * s.vx });
  const add = (s, k, c) => ({ x: s.x + c * k.x, y: s.y + c * k.y, vx: s.vx + c * k.vx, vy: s.vy + c * k.vy });
  let s = { ...st };
  const steps = Math.round(dt / h);
  for (let i = 0; i < steps; i++) {
    const k1 = f(s), k2 = f(add(s, k1, h / 2)), k3 = f(add(s, k2, h / 2)), k4 = f(add(s, k3, h));
    s = { x: s.x + h / 6 * (k1.x + 2 * k2.x + 2 * k3.x + k4.x), y: s.y + h / 6 * (k1.y + 2 * k2.y + 2 * k3.y + k4.y),
      vx: s.vx + h / 6 * (k1.vx + 2 * k2.vx + 2 * k3.vx + k4.vx), vy: s.vy + h / 6 * (k1.vy + 2 * k2.vy + 2 * k3.vy + k4.vy) };
  }
  return s;
}
function fly(s, pilot) { let g = 0; while (!s.done && g++ < 100000) s = flStep(s, 0.25, pilot(s)); return s; }

test('mean motion comes from the orbit: a 420 km orbit takes about 93 minutes', () => {
  const n = flMeanMotion(420);
  near(2 * Math.PI / n / 60, 92.8, 0.3, 'period, min');
  assert.ok(flMeanMotion(1100) < n, 'higher orbits are slower');
});

test('CW: the closed-form coast matches the equations integrated step by step', () => {
  const n = flMeanMotion(780);
  const st = { x: 35, y: -300, vx: 0.1, vy: 0.6 };
  for (const dt of [10, 300, 2000]) {
    const a = flPropagate(st, n, dt), b = cwRK4(st, n, dt);
    for (const k of ['x', 'y', 'vx', 'vy']) near(a[k], b[k], k[0] === 'v' ? 1e-6 : 1e-4, `${k} after ${dt} s`);
  }
  // Two coasts make one; a point on the V-bar at rest stays put; drift-free motion (vy = -2 n x) repeats each orbit.
  const ab = flPropagate(flPropagate(st, n, 123), n, 456), c = flPropagate(st, n, 579);
  for (const k of ['x', 'y', 'vx', 'vy']) near(ab[k], c[k], 1e-6, `composition ${k}`);
  const hold = flPropagate({ x: 0, y: -200, vx: 0, vy: 0 }, n, 3000);
  near(hold.x, 0, 1e-9, 'hold x'); near(hold.y, -200, 1e-9, 'hold y');
  const free = { x: 50, y: 0, vx: 0, vy: -2 * n * 50 };
  const back = flPropagate(free, n, 2 * Math.PI / n);
  near(back.x, 50, 1e-6, 'periodic x'); near(back.y, 0, 1e-6, 'periodic y');
  // Closing along-track drags the lift up: the Coriolis term the pilot has to fight.
  assert.ok(flPropagate({ x: 0, y: -300, vx: 0, vy: 1 }, n, 120).x > 5);
});

test('a burn changes velocity by the commanded delta-v, and fuel pays for it, never below zero', () => {
  const s = flNewApproach({ altKm: 420, u: 0.3 });
  const b = flBurn(s, 0.3, -0.4);
  near(b.vx - s.vx, 0.3, 1e-12, 'dvx'); near(b.vy - s.vy, -0.4, 1e-12, 'dvy');
  near(s.fuel - b.fuel, 0.5, 1e-12, 'fuel spent is |dv|'); near(b.fuelUsed, 0.5, 1e-12, 'fuel used');
  assert.equal(b.x, s.x, 'an impulse does not move the lift');
  const big = flBurn({ ...s, fuel: 1 }, 0, 3);
  near(big.vy - s.vy, 1, 1e-12, 'a burn bigger than the fuel left is cut to it'); assert.equal(big.fuel, 0);
  // Held thrusters: accel per axis per second, fuel accounted to the same total.
  const h = flStep(s, 2, { x: 0, y: 1 });
  near(h.fuelUsed, 2 * FL_RULES.accel, 1e-9, 'two seconds of prograde');
  near(s.fuel - h.fuel, h.fuelUsed, 1e-12, 'fuel books balance');
  assert.ok(flStep(s, 2, { x: 0, y: 0 }).fuelUsed === 0, 'coasting is free');
});

test('docking tolerances: slow and on the axis docks; fast, off the axis or sliding sideways does not', () => {
  const base = { ...flNewApproach({ altKm: 420 }), y: -0.5, x: 0.2, vx: 0, vy: 0.15 };
  let s = flStep(base, 10);
  assert.equal(s.outcome, 'docked'); assert.ok(s.contact.speed <= FL_RULES.maxClosing);
  s = flStep({ ...base, vy: FL_RULES.maxClosing + 0.1 }, 10);
  assert.deepEqual([s.outcome, s.reason], ['failed', 'fast']);
  s = flStep({ ...base, x: FL_RULES.maxOffset + 1 }, 10);
  assert.deepEqual([s.outcome, s.reason], ['failed', 'misaligned']);
  s = flStep({ ...base, vx: FL_RULES.maxLateral + 0.1 }, 10);
  assert.deepEqual([s.outcome, s.reason], ['failed', 'misaligned']);
  s = flStep({ ...base, x: FL_RULES.captureM + 5 }, 400);
  assert.deepEqual([s.outcome, s.reason], ['failed', 'drift'], 'passing beside the ship is a miss');
});

test('a scripted careful approach docks from every start, in 30 to 90 seconds on the page, within the fuel', () => {
  for (const alt of [420, 780, 1100]) for (const u of [0.05, 0.3, 0.55, 0.8, 0.99]) {
    const s = fly(flNewApproach({ altKm: alt, u }), flPilot);
    const r = flResult(s);
    assert.equal(r.outcome, 'docked', `${alt} km, u ${u}: ${JSON.stringify(r)}`);
    const real = s.t / FL_RULES.warp;
    assert.ok(real >= 30 && real <= 90, `${real} s on the page`);
    assert.ok(r.fuelUsed < FL_RULES.fuel);
  }
});

test('reckless approaches fail: too fast, out of fuel, or drifting away', () => {
  // Burn hard towards the port and never brake (keep the axis): too fast at contact.
  const rush = s => ({ x: flPilot(s).x, y: s.vy < 2 ? 1 : 0 });
  assert.deepEqual([flResult(fly(flNewApproach({ altKm: 420, u: 0.3 }), rush)).outcome, flResult(fly(flNewApproach({ altKm: 420, u: 0.3 }), rush)).reason], ['failed', 'fast']);
  // Hold the prograde thruster down: the fuel runs out.
  assert.equal(fly(flNewApproach({ altKm: 420, u: 0.3 }), () => ({ x: 0, y: 1 })).reason, 'fuel');
  // Back away: drifting away from the ship.
  const away = fly(flNewApproach({ altKm: 420, u: 0.7 }), s => ({ x: 0, y: s.vy > -1.5 ? -1 : 0 }));
  assert.equal(away.reason, 'drift');
  // Do nothing: the Coriolis term carries the lift up and off the axis; the window closes.
  const coast = fly(flNewApproach({ altKm: 420, u: 0.3 }), () => ({ x: 0, y: 0 }));
  assert.equal(coast.outcome, 'failed'); assert.ok(coast.x > 50);
  // Readouts behave.
  const s = flNewApproach({ altKm: 420 });
  near(flRange(s), Math.hypot(s.x, s.y), 1e-12, 'range'); near(flClosing(s), s.vy * -s.y / flRange(s), 1e-12, 'closing');
});

// ------------------------------------------------------------ the desk

function runToApproach(seed, until = Infinity) {
  const d = newDesk({ seed, provider: prov });
  for (let g = 0; g < 5000 && !d.ended; g++) {
    advance(d, prov, 720);
    if (d.card && d.card.kind === 'approach') return d;
    if (d.card) answerCard(d, d.card.options[0].id);
    for (const x of pending(d)) decide(d, x.id, x.options[0].id);
    if (d.t > until) break;
  }
  return d;
}
function play(seed, onApproach) {
  const d = newDesk({ seed, provider: prov });
  const seen = [];
  for (let g = 0; g < 5000 && !d.ended; g++) {
    advance(d, prov, 720);
    if (d.card && d.card.kind === 'approach') { seen.push({ ...d.card, t: d.t }); onApproach(d); continue; }
    if (d.card) answerCard(d, d.card.options[0].id);
    for (const x of pending(d)) decide(d, x.id, x.options[0].id);
  }
  return { d, seen };
}

test('offers are rare and seeded: 2 to 4 a run, the same for the same seed, one kept for the last lifts', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const a = play(seed, d => answerCard(d, 'guidance')), b = play(seed, d => answerCard(d, 'guidance'));
    assert.ok(a.seen.length >= 2 && a.seen.length <= FL_DESK.maxPerRun, `seed ${seed}: ${a.seen.length} offers`);
    assert.deepEqual(a.seen.map(c => c.depId + c.approach), b.seen.map(c => c.depId + c.approach));
    assert.ok(a.seen.some(c => c.approach === 'final'), `seed ${seed}: the last lifts get one`);
    assert.equal(JSON.stringify(a.d), JSON.stringify(b.d));
    for (const c of a.seen) {
      const dep = a.d.departures.find(x => x.id === c.depId);
      assert.equal(c.risky, c.approach === 'escort' || c.approach === 'debris');
      if (c.approach === 'escort') assert.equal(dep.escort, false);
      assert.equal(c.options[0].id, 'guidance', 'guidance is the first choice');
      assert.ok(!/—/.test(c.text + c.options.map(o => o.note).join(' ')), 'no em-dash');
      assert.ok(c.risky === /chance the lift is lost/.test(c.options[1].note), 'risk stated only when there is one');
    }
  }
});

test('the card stops the clock when the lift reaches its ship; guidance docks it as before', () => {
  const d = runToApproach(1);
  assert.equal(d.card.kind, 'approach');
  const dep = d.departures.find(x => x.id === d.card.depId);
  assert.equal(dep.status, 'flying'); assert.ok(d.t >= dep.arrive);
  const t = d.t;
  assert.equal(advance(d, prov, 600).stopped, 'card'); assert.equal(d.t, t, 'held');
  answerCard(d, 'guidance');
  assert.equal(d.card, null); assert.equal(dep.approach.result, 'guidance');
  advance(d, prov, 60);
  assert.equal(dep.status, 'docked');
  assert.ok(dep.aboard.every(id => d.people[id].fate === 'saved' || d.people[id].fate === 'died'));
});

test('flying it: the card waits for the result; docking well gives one seat on the craft\'s next lift', () => {
  const d = runToApproach(2);
  const depId = d.card.depId, dep = d.departures.find(x => x.id === depId);
  answerCard(d, 'fly');
  assert.ok(d.card && d.card.flying, 'card held while the page flies');
  assert.equal(advance(d, prov, 600).stopped, 'card');
  // Save and load in the middle of the flight: the card is offered again.
  const copy = loadDesk(JSON.stringify(d));
  assert.equal(copy.card.kind, 'approach');
  const s = fly(flNewApproach({ altKm: dep.approach.altKm, u: dep.approach.u }), flPilot);
  resolveApproach(d, depId, flResult(s));
  assert.equal(d.card, null);
  assert.equal(dep.approach.result, 'docked');
  advance(d, prov, 60);
  assert.equal(dep.status, 'docked');
  for (let g = 0; g < 200; g++) { const next = d.departures.find(x => x.craftId === dep.craftId && x !== dep && x.launch > dep.launch); if (next) break; advance(d, prov, 720); if (d.card) answerCard(d, d.card.options[0].id); }
  const next = d.departures.find(x => x.craftId === dep.craftId && x !== dep && x.launch > dep.launch);
  assert.ok(next, 'the craft flies again');
  assert.equal(next.flSeat, FL_DESK.seatOnSuccess);
  assert.equal(seatsOf(next), next.seats + next.bonus + FL_DESK.seatOnSuccess - next.req);
  assert.throws(() => resolveApproach(d, depId, { outcome: 'docked' }), /no approach/);
});

test('missing it: a second pass hours later; only the risky cases can lose the lift, about one time in five', () => {
  let losses = 0, risky = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const d = newDesk({ seed, provider: prov });
    let dep = null;
    for (let g = 0; g < 400 && !dep; g++) {
      advance(d, prov, 360);
      if (d.card) { if (d.card.kind === 'approach') resolveApproach(d, d.card.depId, { outcome: 'guidance' }); else answerCard(d, d.card.options[0].id); }
      dep = d.departures.find(x => x.status === 'flying' && !x.approach && !x.lost);
    }
    const kind = seed % 2 ? 'escort' : 'final';
    flOffer(d, dep, kind);
    for (let g = 0; g < 100 && !d.card; g++) advance(d, prov, 60);
    assert.equal(d.card.depId, dep.id);
    const t = d.t;
    resolveApproach(d, dep.id, { outcome: 'failed', reason: 'fast', speed: 0.9 });
    const ship = d.ships.find(s => s.id === dep.shipId);
    assert.equal(dep.arrive, Math.min(t + FL_DESK.secondPassMin, ship.lastSafe));
    if (kind === 'escort') { risky++; if (dep.lost) losses++; } else assert.equal(dep.lost, false, 'no loss when not risky');
    advance(d, prov, FL_DESK.secondPassMin + 60);
    assert.ok(dep.status === (dep.lost ? 'lost' : 'docked'));
  }
  assert.ok(losses >= 1 && losses <= risky * 0.45, `${losses} of ${risky} risky misses lost`);
});

test('the practice run never offers it, and a whole run flown by the careful pilot stays in balance', () => {
  const t = newDesk({ seed: 1, provider: prov, tutorial: true });
  for (let g = 0; g < 60; g++) { advance(t, prov, MIN_PER_DAY); if (t.card) answerCard(t, t.card.options[0].id); }
  assert.ok(t.departures.every(x => !x.approach));
  const { d, seen } = play(3, d0 => {
    const dep = d0.departures.find(x => x.id === d0.card.depId);
    answerCard(d0, 'fly');
    resolveApproach(d0, dep.id, flResult(fly(flNewApproach({ altKm: dep.approach.altKm, u: dep.approach.u }), flPilot)));
  });
  const R = deskReport(d);
  assert.ok(seen.length >= 2);
  assert.equal(R.flown, seen.length); assert.equal(R.flownDocked, seen.length);
  assert.ok(R.cases >= 100 && R.lifts >= 30);
  const counted = R.saved.length + R.lost.length + R.died.length + R.denied.length + R.expired.length + R.stranded.length + R.refused.length + R.taken.length;
  assert.equal(counted, Object.keys(d.people).length, 'every person has an end');
});
