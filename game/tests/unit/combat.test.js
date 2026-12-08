import test from 'node:test';
import assert from 'node:assert/strict';
import { Mission } from '../../js/sim/mission.js';
import { SKIRMISHES } from '../../js/story/skirmish.js';
import { DT } from '../../js/sim/world.js';
import { add, qRot, FWD } from '../../js/physics/vec.js';

test('guided missile locks onto a raider in the nose cone and hits it', () => {
  const m = new Mission(SKIRMISHES[0], { seed: 7 });
  assert.equal(m.launch(), true);
  // Step past launch rail
  for (let i = 0; i < 240; i++) m.step(DT);
  assert.equal(m.playerCraft, 'fighter');
  const f = m.fighter;
  assert.ok(f && f.alive);
  const r = m.activeRaiders()[0];
  assert.ok(r);
  // Place raider directly ahead of fighter within lock range
  const fwd = qRot(f.q, FWD);
  r.pos = add(f.pos, [fwd[0] * 1100, fwd[1] * 1100, fwd[2] * 1100]);
  r.vel = f.vel.slice();
  m.selected = r.id;
  for (let i = 0; i < 80; i++) m.step(DT);
  assert.ok(m.lockProgress >= 0.99, `expected lockProgress >= 0.99, got ${m.lockProgress}`);
  const fired = m.fireMissile();
  assert.equal(fired, true);
  assert.equal(f.ctl.missiles, 5);
  assert.equal(m.world.missiles.length, 1);
  // Step until missile hits
  const hpBefore = r.hull;
  for (let i = 0; i < 360; i++) m.step(DT);
  assert.ok(r.hull < hpBefore || !r.alive, 'missile should damage the raider');
});

test('decoy flares seduce incoming guided missiles', () => {
  const m = new Mission(SKIRMISHES[0], { seed: 7 });
  m.launch();
  for (let i = 0; i < 240; i++) m.step(DT);
  const f = m.fighter, r = m.activeRaiders()[0];
  m.world.fireMissile(r, f, { speed: 950, acc: 250, turnRate: 3, life: 8, damage: 50 });
  assert.equal(m.world.missiles.length, 1);
  assert.equal(m.deployFlare(), true);
  assert.equal(f.ctl.flares, 7);
  m.step(DT);
  assert.equal(m.world.missiles[0].decoyed, true);
});

test('afterburner boost increases acceleration and consumes capacitor', () => {
  const m = new Mission(SKIRMISHES[0], { seed: 7 });
  m.launch();
  for (let i = 0; i < 240; i++) m.step(DT);
  const f = m.fighter;
  const cap0 = f.ctl.boost;
  m.input.thrust = 1;
  m.input.boost = true;
  m.step(DT);
  assert.equal(f.ctl.boostOn, true);
  assert.ok(f.ctl.boost < cap0, 'boost capacitor should drain');
});

test('escort orders and skirmish scenarios step cleanly', () => {
  for (const sk of SKIRMISHES) {
    const m = new Mission(sk, { seed: 11 });
    m.setEscortOrder('cover');
    assert.equal(m.escortOrder, 'cover');
    m.setEscortOrder('hold');
    assert.equal(m.escortOrder, 'hold');
    m.setEscortOrder('attack');
    assert.equal(m.escortOrder, 'attack');
    for (let i = 0; i < 120; i++) m.step(DT);
    assert.ok(m.world.entities.length >= 3);
  }
});

test('fighter destruction resets phase and launching state cleanly', () => {
  const m = new Mission(SKIRMISHES[0], { seed: 7 });
  m.launch();
  for (let i = 0; i < 240; i++) m.step(DT);
  m.phase = 'return';
  m.world.damage(m.fighter, 9999);
  m.step(DT);
  assert.equal(m.playerCraft, 'carrier');
  assert.equal(m.phase, 'play');
  assert.equal(m.flags.launching, null);
});

test('a raider that rams the carrier bounces off; the carrier barely moves (kick shared by mass)', () => {
  const m = new Mission(SKIRMISHES[0], { seed: 7 });
  const c = m.carrier, r = m.raiders[0];
  const fwd = qRot(c.q, FWD);
  r.pos = add(c.pos, [fwd[0] * 170, fwd[1] * 170, fwd[2] * 170]);
  r.vel = add(c.vel, [-fwd[0] * 100, -fwd[1] * 100, -fwd[2] * 100]);
  const cv0 = c.vel.slice(), rv0 = r.vel.slice();
  m.world._collisions();
  const dC = Math.hypot(...c.vel.map((v, i) => v - cv0[i])), dR = Math.hypot(...r.vel.map((v, i) => v - rv0[i]));
  assert.ok(dC < 1, `carrier kicked ${dC.toFixed(2)} m/s`);
  assert.ok(dR > 100, `raider should rebound, changed ${dR.toFixed(1)} m/s`);
});

test('debris that reaches the carrier still strikes her for its full damage', () => {
  const m = new Mission(SKIRMISHES[0], { seed: 7 });
  const c = m.carrier, side = qRot(c.q, [1, 0, 0]);
  const h = m.spawn('debris', { name: 'Debris', team: 'hazard', size: 2, hull: 20, dmg: 320 },
    { pos: add(c.pos, side.map(x => x * 400)), vel: add(c.vel, side.map(x => x * -60)) });
  const hull0 = c.hull;
  for (let i = 0; i < 600; i++) m.step(DT);
  assert.equal(h.alive, false);
  assert.equal(m.stats.struck, 1, 'the strike rule applies (the bump code and the PDCs leave big chunks alone)');
  assert.ok(hull0 - c.hull >= 300, `carrier took ${hull0 - c.hull}`);
});

test('point-defence guns break up small rubble on course for the ship, not rubble passing by', () => {
  const m = new Mission(SKIRMISHES[0], { seed: 7 });
  const c = m.carrier, side = qRot(c.q, [1, 0, 0]), up = qRot(c.q, [0, 1, 0]);
  const toward = m.spawn('debris', { name: 'In', team: 'hazard', size: 1, hull: 6, dmg: 160 },
    { pos: add(c.pos, side.map(x => x * 1500)), vel: add(c.vel, side.map(x => x * -60)) });
  const past = m.spawn('debris', { name: 'By', team: 'hazard', size: 1, hull: 6, dmg: 160 },
    { pos: add(c.pos, side.map((x, i) => x * -1500 + up[i] * 1200)), vel: add(c.vel, side.map(x => x * 60)) });
  for (let i = 0; i < 200; i++) m.step(DT);
  assert.equal(toward.alive, false, 'rubble on course is shot down');
  assert.equal(past.alive, true, 'rubble passing well clear is left alone');
});

test('losing the fighter after the mission is over does not reopen it', () => {
  const m = new Mission(SKIRMISHES[0], { seed: 7 });
  m.launch();
  for (let i = 0; i < 240; i++) m.step(DT);
  m._finish(true, 'test');
  const result = m.result;
  m.world.damage(m.fighter, 1e6, null);
  m.step(DT);
  assert.equal(m.phase, 'done');
  assert.equal(m.result, result);
});
