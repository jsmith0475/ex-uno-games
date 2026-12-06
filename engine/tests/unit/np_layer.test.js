// The Noah Protocol flight layer (js/np/np.js): the pure parts that decide which step a lift is in, which guidance
// program fits it and what the player is told to do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { npPhase, npGuide, npHint, npAid, NP_RESULT_KEY } from '../../js/np/np.js';

const base = { lost: false, docked: false, landed: false, inOrbit: false, atmo: 72000, altitude: 0, apoapsis: 0, periapsis: -600000, distance: null, relSpeed: 0 };

test('np: phases follow the lift from the pad to the ring', () => {
  assert.equal(npPhase(null), 'lost');
  assert.equal(npPhase({ ...base, lost: true }), 'lost');
  assert.equal(npPhase({ ...base, landed: true }), 'pad');
  assert.equal(npPhase({ ...base, altitude: 20000, apoapsis: 40000 }), 'ascent');
  assert.equal(npPhase({ ...base, altitude: 60000, apoapsis: 82000 }), 'coast');
  assert.equal(npPhase({ ...base, inOrbit: true, altitude: 82000, apoapsis: 83000, periapsis: 80000, distance: 400000 }), 'orbit');
  assert.equal(npPhase({ ...base, inOrbit: true, altitude: 150000, distance: 1800 }), 'near');
  assert.equal(npPhase({ ...base, inOrbit: true, altitude: 150000, distance: 120 }), 'close');
  assert.equal(npPhase({ ...base, inOrbit: true, docked: true }), 'docked');
});

test('np: one guidance program per phase, and none once docked or lost', () => {
  assert.equal(npGuide('pad').id, 'ascent');
  assert.equal(npGuide('ascent').id, 'ascent');
  assert.equal(npGuide('coast').id, 'ascent');
  assert.equal(npGuide('orbit').id, 'rendezvous');
  assert.equal(npGuide('near').id, 'rendezvous');
  assert.equal(npGuide('close').id, 'dock');
  assert.equal(npGuide('docked'), null);
  assert.equal(npGuide('lost'), null);
});

test('np: every phase has a plain hint with no long dashes', () => {
  for (const ph of ['pad', 'ascent', 'coast', 'orbit', 'near', 'close', 'docked', 'lost']) {
    const t = npHint(ph, { altitude: 30000, distance: 4200, relSpeed: 0.42 });
    assert.ok(t.length > 10 && !/[–—]/.test(t), ph + ': ' + t);
  }
  assert.match(npHint('orbit', { distance: 4200 }), /4\.2 km/);
  assert.match(npHint('close', { relSpeed: 0.42 }), /0\.4 m\/s/);
  assert.equal(NP_RESULT_KEY, 'exuno-np.flight.result.v1');
});

test('np: the docking aid points the way and says what to do', () => {
  let a = npAid({ x: 6, y: 80, z: 1 }, 0);
  assert.equal(a.dir, 'right'); assert.ok(a.x > 0 && a.x <= 1 && Math.abs(a.z) < a.x); assert.match(a.say, /to your right\. Slide right/);
  a = npAid({ x: 0.5, y: 80, z: -9 }, 0.3);
  assert.equal(a.dir, 'down'); assert.ok(a.z < 0);
  assert.match(npAid({ x: 0.1, y: 60, z: 0.2 }, 0).say, /Push forward/);
  assert.match(npAid({ x: 0.1, y: 20, z: 0.2 }, 2).say, /Too fast/);
  assert.match(npAid({ x: 0.1, y: 20, z: 0.2 }, 0.5).say, /coast in/);
  assert.match(npAid({ x: 0, y: -30, z: 0 }, 0).say, /behind you/);
  assert.match(npAid({ x: 3, y: 30, z: 0 }, 0, 0.1).say, /gas is low/);
  assert.match(npAid({ x: 3, y: 30, z: 0 }, 0, 0).say, /abort/);
  for (const o of [{ x: 300, y: 5, z: -300 }, { x: 0, y: 0, z: 0 }]) { const r = npAid(o); assert.ok(Math.abs(r.x) <= 1 && Math.abs(r.z) <= 1); }
});
