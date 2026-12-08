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
