// Lift Operations (lifts/core/campaign.js): the calendar, the seats and what a flight's result does to them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lfNew, lfNext, lfApply, lfSendOnGuidance, lfOver, lfSummary, lfManifest, lfDate, lfSave, lfLoad,
  LF_END_DAY, LF_TURN_DAYS, LF_ABORT_DAYS, LF_LOSS_DAYS, LF_BASE_SEATS, LF_MAX_SEATS, LF_STEP_SEATS, LF_GUIDANCE_MARGIN, LF_LIST } from '../../lifts/core/campaign.js';

const docked = (mission, used = {}) => ({ mission, outcome: 'docked', used: { ascent: false, rendezvous: false, dock: false, ...used }, fuel: 0.5, flightSeconds: 200 });

test('lifts: the calendar runs from 2 January to 10 August 2097', () => {
  assert.equal(lfDate(0), '2 Jan 2097');
  assert.equal(lfDate(LF_END_DAY), '10 Aug 2097');
  assert.equal(LF_END_DAY, 220);
});

test('lifts: the first lift is an empty proving flight and only the docking is open', () => {
  const c = lfNew(7), lift = lfNext(c);
  assert.equal(lift.n, 1); assert.equal(lift.seats, 0); assert.ok(lift.proving);
  assert.deepEqual(lift.options.map(o => [o.id, o.locked]), [['dock', false], ['rendezvous', true], ['lift', true]]);
});

test('lifts: docking unlocks the chase, the chase unlocks the whole lift', () => {
  const c = lfNew(7);
  lfApply(c, docked('dock'));
  assert.deepEqual(lfNext(c).options.map(o => o.locked), [false, false, true]);
  lfApply(c, docked('rendezvous'));
  assert.deepEqual(lfNext(c).options.map(o => o.locked), [false, false, false]);
});

test('lifts: a docked lift delivers its seats and steps flown by hand raise the cleared load', () => {
  const c = lfNew(7);
  let e = lfApply(c, docked('dock'));
  assert.equal(e.delivered, 0); assert.deepEqual(e.hand, ['dock']); assert.equal(c.seatsCleared, LF_BASE_SEATS + LF_STEP_SEATS); assert.equal(c.day, LF_TURN_DAYS);
  e = lfApply(c, docked('rendezvous', { rendezvous: true }));
  assert.equal(e.delivered, LF_BASE_SEATS + LF_STEP_SEATS); assert.deepEqual(e.hand, ['dock']);
  e = lfApply(c, docked('lift', { ascent: true, rendezvous: true, dock: true }));
  assert.deepEqual(e.hand, []); assert.equal(e.earned, 0);
  assert.equal(c.delivered, 2 * (LF_BASE_SEATS + LF_STEP_SEATS) + LF_STEP_SEATS);
  for (let i = 0; i < 30 && !lfOver(c); i++) lfApply(c, docked('lift'));
  assert.ok(c.seatsCleared <= LF_MAX_SEATS);
});

test('lifts: a lost lifter loses its people, six weeks and the earned load; an abort costs nine days and nobody', () => {
  const c = lfNew(7);
  lfApply(c, docked('dock'));
  const day = c.day;
  let e = lfApply(c, { mission: 'dock', outcome: 'lost', used: {} });
  assert.equal(e.lost, LF_BASE_SEATS + LF_STEP_SEATS); assert.equal(c.lost, e.lost); assert.equal(c.seatsCleared, LF_BASE_SEATS); assert.equal(c.day, day + LF_LOSS_DAYS);
  e = lfApply(c, { mission: 'dock', outcome: 'aborted', used: {} });
  assert.equal(e.delivered + e.lost, 0); assert.equal(c.day, day + LF_LOSS_DAYS + LF_ABORT_DAYS);
});

test('lifts: guidance alone flies with empty seats and earns nothing', () => {
  const c = lfNew(7);
  lfApply(c, docked('dock', { dock: true }));
  const e = lfSendOnGuidance(c);
  assert.equal(e.delivered, LF_BASE_SEATS - LF_GUIDANCE_MARGIN); assert.equal(c.seatsCleared, LF_BASE_SEATS);
});

test('lifts: the campaign ends when the fleet leaves, and the summary adds up', () => {
  const c = lfNew(7);
  let n = 0;
  while (!lfOver(c) && n++ < 50) lfApply(c, docked('dock'));
  assert.ok(lfOver(c)); assert.equal(lfNext(c), null);
  assert.equal(c.flown, 11);
  const s = lfSummary(c);
  assert.equal(s.delivered + s.left + s.lost, LF_LIST);
  assert.ok(['bright', 'steady', 'thin'].includes(s.tone));
  assert.equal(lfSummary(lfNew(1)).delivered, 0);
});

test('lifts: the manifest is stable for a campaign and differs between lifts; a save round-trips', () => {
  const c = lfNew(7);
  const a = lfManifest(c, 2, 40), b = lfManifest(c, 2, 40), d = lfManifest(c, 3, 40);
  assert.equal(a.length, 40); assert.deepEqual(a, b); assert.notDeepEqual(a, d);
  assert.ok(a.every(p => p.name && p.age >= 2 && p.role));
  lfApply(c, docked('dock'));
  assert.deepEqual(lfLoad(lfSave(c)), c);
  assert.equal(lfLoad('{"v":99}'), null); assert.equal(lfLoad('nonsense'), null);
});
