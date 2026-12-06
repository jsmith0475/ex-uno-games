// The first mission, flown without a screen. The crew's helm must be able to win it; doing nothing must lose it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FirstLift, FIRST_LIFT } from '../../js/sim/first_lift.js';
import { DT } from '../../js/sim/world.js';
import { SPECS } from '../../js/sim/specs.js';
import { R_EARTH } from '../../js/physics/earth.js';
import { len, dist } from '../../js/physics/vec.js';

function fly(seed, helm, limit = 900) {
  const m = new FirstLift({ seed });
  if (helm) m.carrier.ctl.helm = true;
  for (let k = 0; k < 60 * limit && m.phase !== 'done'; k++) {
    if (helm && m.canLaunch() && m.time > FIRST_LIFT.alarm + 3) m.launch();
    if (helm && m.fighter) m.fighter.ctl.helm = true;
    m.step(DT);
    m.world.events.length = 0;
  }
  return m;
}

test('the mission starts with the carrier 30 km behind the terminal at 420 km', () => {
  const m = new FirstLift({ seed: 1 });
  assert.ok(Math.abs(len(m.station.pos) - R_EARTH - 420e3) < 3000, `station altitude ${len(m.station.pos) - R_EARTH}`);
  const d = dist(m.carrier.pos, m.station.pos);
  assert.ok(d > 25e3 && d < 36e3, `carrier ${d} m from the terminal`);
  assert.equal(m.lifters.length, 3);
  assert.equal(m.lifters.reduce((n, l) => n + l.spec.seats, 0), 2400);
});

test('flown by the crew, every lifter docks, both raiders are driven off and the interceptor lands', () => {
  for (const seed of [7, 21]) {
    const m = fly(seed, true);
    assert.equal(m.phase, 'done', `seed ${seed} finished`);
    const r = m.result;
    assert.equal(r.saved, 2400, `seed ${seed}: ${JSON.stringify(r)}`);
    assert.equal(r.drivenOff, 2);
    assert.equal(r.landed, true);
    assert.ok(r.time < 700, `took ${r.time}`);
    // on the deck means inside the ship
    assert.ok(dist(m.fighter.pos, m.carrier.pos) < 80);
  }
});

test('with nobody flying, the raiders take the convoy', () => {
  const m = fly(7, false);
  assert.equal(m.phase, 'done');
  assert.ok(m.result.liftersLost >= 2, JSON.stringify(m.result));
  assert.ok(m.result.saved < 2400);
});

test('the same seed plays the same way', () => {
  const a = fly(5, true).result, b = fly(5, true).result;
  assert.deepEqual(a, b);
});

test('ship numbers stay in the range the mission was tuned for', () => {
  assert.ok(SPECS.interceptor.hull > 0 && SPECS.raider.hull >= 200);
  assert.ok(SPECS.carrier.mainAcc <= 10, 'strong, but not magic');
  assert.equal(SPECS.lifter.seats, 800);
});
