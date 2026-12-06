// Every mission in the story, flown without a screen. The crew's helm must be able to finish each one, the
// captain's choices must change what happens, and doing nothing must not win.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Mission } from '../../js/sim/mission.js';
import { MISSIONS, ACTS, newCampaign, storyFor, record, nextMission, introOf, daysLeft, load, save, SAVE_KEY } from '../../js/story/campaign.js';
import { CAST } from '../../js/story/cast.js';
import { ending } from '../../js/story/ending.js';
import { dist, norm, sub, addScaled } from '../../js/physics/vec.js';
import { DT } from '../../js/sim/world.js';
import { SPECS } from '../../js/sim/specs.js';
import { R_EARTH } from '../../js/physics/earth.js';
import { len } from '../../js/physics/vec.js';

const byId = id => MISSIONS.find(m => m.id === id);
function fly(sc, { pick = 0, helm = true, seed = 7, limit = 1500, story } = {}) {
  const m = new Mission(sc, { seed, story });
  if (helm) m.carrier.ctl.helm = m.carrier.ctl.helmWanted = true;
  for (let k = 0; k < 60 * limit && m.phase !== 'done'; k++) {
    if (m.pendingChoice) m.choose(pick);
    if (helm) { m.player.ctl.helm = true; if (m.canLaunch()) { m.launch(); m.fighter.ctl.helm = true; } }
    m.step(DT); m.world.events.length = 0;
  }
  return m;
}
const flown = new Map();
const crewRun = id => { if (!flown.has(id)) flown.set(id, fly(byId(id))); return flown.get(id); };

test('the story is in order: numbered missions, dated from 2089 toward 10 August 2097', () => {
  assert.equal(MISSIONS.length, 25);
  assert.deepEqual(MISSIONS.map(m => m.n), MISSIONS.map((m, i) => i + 1), 'missions are numbered in order with none missing');
  let last = 0;
  for (const sc of MISSIONS) {
    assert.ok(ACTS.some(a => a.n === sc.act), sc.id + ' act');
    const t = Date.parse(sc.date + 'Z'); assert.ok(t > last, sc.id + ' date order'); last = t;
    assert.ok(daysLeft(sc.date) >= 0 && daysLeft(sc.date) < 3100, sc.id + ' days left');
    for (const k of ['title', 'where']) assert.equal(typeof sc[k], 'string', sc.id + ' ' + k);
    for (const story of [{}, { saved_riggers: false, brotherSaved: true, crewKnows: false, raidersAboard: true, yardPace: 'fast' }]) {
      const intro = introOf(sc, story); assert.ok(intro.length >= 2 && intro.every(l => l && typeof l[0] === 'string' && typeof l[1] === 'string'), sc.id + ' has people talking before it');
    }
    assert.ok(sc.brief.length >= 2, sc.id + ' has orders');
    assert.equal(typeof sc.debrief, 'function');
  }
  assert.equal(new Set(MISSIONS.map(m => m.id)).size, MISSIONS.length);
  assert.equal(daysLeft('2097-08-09'), 1);
  assert.ok(CAST.length >= 5);
});

for (const sc of MISSIONS) test(`flown by the crew: ${sc.n}. ${sc.title}`, () => {
  const m = crewRun(sc.id), r = m.result;
  assert.equal(m.phase, 'done', `stuck at step ${m.si} after ${m.time.toFixed(0)} s`);
  assert.ok(r.success, 'crew run failed: ' + r.why);
  assert.ok(m.carrier.hull > 0);
  assert.ok(m.comms.length >= 4, 'the crew talk during the mission');
  const d = sc.debrief(m, r); assert.ok(d.title && d.text);
  assert.ok(len(m.carrier.pos) - R_EARTH > 200e3, 'the ship stayed in orbit');
});

test('a craft cannot pass through a solid body: the carrier is stopped at a station hull', () => {
  const m = new Mission(byId('a1-the-order'), { seed: 7 });
  const st = m.station, R = st.spec.radius;                 // the wheel station (radius 270)
  const toward = norm(sub(st.pos, m.carrier.pos));
  m.carrier.pos = addScaled(st.pos, toward, -(R + 400));     // start 400 m off the hull
  m.carrier.vel = addScaled(st.vel, toward, 120);            // drive straight at the centre at 120 m/s
  let minClear = Infinity;
  for (let k = 0; k < 60 * 20; k++) { m.step(DT); minClear = Math.min(minClear, dist(m.carrier.pos, st.pos)); }
  assert.ok(minClear > R - 80, `carrier passed into the station (closest ${minClear.toFixed(0)} m, hull radius ${R})`);
  assert.ok((m.stats.bumped || 0) > 0, 'the hard contact was registered as a crash');
});

test('with nobody flying, no mission is won', () => {
  for (const id of ['a1-the-pass', 'a1-rescue', 'a2-ice-from-the-moon', 'a2-the-first-raid', 'a3-first-lift', 'a3-the-long-way-up']) {
    const m = fly(byId(id), { helm: false, limit: 1300 });
    assert.ok(!(m.result && m.result.success), id + ' was won by doing nothing');
  }
});

test('the captain\'s choices change what happens and are remembered', () => {
  const a = crewRun('a1-something-in-the-dark'), b = fly(byId('a1-something-in-the-dark'), { pick: 1 });
  assert.notEqual(a.out.data, b.out.data);
  const fam = crewRun('a1-rescue'), rig = fly(byId('a1-rescue'), { pick: 1 });
  assert.equal(fam.out.first, 'families'); assert.equal(rig.out.first, 'riggers');
  assert.equal(fam.result.saved, 135);
  const c = newCampaign();
  record(c, byId('a1-something-in-the-dark'), b.result, byId('a1-something-in-the-dark').debrief(b, b.result));
  assert.equal(storyFor(c).data, b.out.data);
});

test('what the captain did before changes who speaks and what it costs later', () => {
  const stake = byId('a2-stake-the-yard');
  assert.notEqual(introOf(stake, { saved_riggers: true })[2][1], introOf(stake, { saved_riggers: false })[2][1], 'Varga remembers Kestrel Ring');
  const sling = byId('a2-the-slingshot'), stop = fly(sling, { pick: 0 }), go = fly(sling, { pick: 1 });
  assert.equal(stop.result.saved, 12); assert.equal(stop.out.iceLate, true);
  assert.equal(go.result.saved, 0); assert.equal(go.result.lost, 7); assert.ok(go.result.time < stop.result.time, 'keeping the window is quicker');
  const guard = byId('a2-guard-the-yard'), give = fly(guard, { pick: 0 }), refuse = fly(guard, { pick: 1, story: { yardPace: 'fast' } });
  assert.equal(give.result.drivenOff, 3); assert.equal(refuse.result.drivenOff, 6, 'refusing Hale brings the second group');
  assert.equal(refuse.result.lost, 2, 'double shifts cost two riggers');
  const dark = byId('a2-dark-cities'), over = fly(dark, { pick: 0 }), rated = fly(dark, { pick: 1 });
  assert.equal(over.result.saved, 1900); assert.equal(rated.result.saved, 1600);
});

test('Act 3: allies, promises and the last pad follow from what was decided', () => {
  const flag = byId('a3-a-flag-nobody-flies'), yes = crewRun(flag.id), no = fly(flag, { pick: 1 });
  assert.equal(yes.out.cruiserAlly, true); assert.equal(no.out.cruiserAlly, false);
  assert.ok(yes.result.saved >= no.result.saved, 'the cruiser\'s guns do not make the lift worse');
  const big = byId('a3-the-big-convoy');
  assert.equal(fly(big, { story: { gaveBarge: true } }).result.lines[2][1], '3 / 3', 'Hale holds his second group back after the barge');
  assert.equal(crewRun(big.id).result.lines[2][1].split(' / ')[1], '6');
  const req = byId('a3-requisition');
  assert.deepEqual([0, 1, 2].map(i => fly(req, { pick: i }).result.saved), [0, 600, 0]);
  const pads = byId('a3-two-pads'), camp = fly(pads, { pick: 1 });
  assert.equal(camp.out.lastSite, 'camp'); assert.equal(camp.result.saved, 2400);
  assert.ok(crewRun(pads.id).result.saved <= 1600);
  const offer = byId('a3-the-offer');
  assert.deepEqual([0, 1, 2].map(i => fly(offer, { pick: i }).out.haleDeal), ['hull', 'carry', 'none']);
  const last = byId('a3-the-last-lift'), withHale = new Mission(last, { story: { haleDeal: 'hull', cruiserAlly: true } });
  assert.equal(withHale.allies.length, 3, 'Halcyon and two of Hale\'s ships fly the last corridor with you');
  assert.equal(new Mission(last, {}).allies.length, 0);
});

test('the ship keeps her station while the captain is away in a small craft', () => {
  const m = crewRun('a3-first-lift');
  assert.ok(dist(m.carrier.pos, m.station.pos) < 6000, 'the Windward is still at the terminal when the interceptor comes home');
});

test('the last day: promises are kept, and the ending reads the whole record back', () => {
  const fin = byId('f-the-tenth-of-august');
  const carry = fly(fin, { pick: 0, story: { haleDeal: 'carry' } });
  assert.equal(carry.result.saved, 3100 + 212); assert.equal(carry.out.hold, 'stay');
  const go = fly(fin, { pick: 1 });
  assert.equal(go.result.saved, 0); assert.equal(go.result.tender, undefined); assert.equal(go.result.set.tender, 'left');
  // a whole campaign, flown by the crew taking the first answer every time
  const c = newCampaign();
  for (const sc of MISSIONS) { const m = fly(sc, { story: storyFor(c) }); assert.ok(m.result && m.result.success, sc.id + ' in sequence'); record(c, sc, m.result, sc.debrief(m, m.result)); }
  assert.equal(nextMission(c), null); assert.equal(c.log.length, 25);
  assert.equal(c.flags.departed, true); assert.equal(c.flags.haleDeal, 'hull');
  const open = ending(c);
  assert.equal(open.title, 'The captain who opened the list'); assert.ok(open.paras.length >= 8); assert.ok(open.paras.some(p => /Kestrel/.test(p)));
  assert.ok(c.saved > 15000, 'people brought aboard over eight years: ' + c.saved);
  const kept = ending({ ...newCampaign(), saved: 9000, lost: 4000, log: MISSIONS.map(m => m.id), flags: { haleDeal: 'none', lastSite: 'listed', requisition: 'seize', cruiserAlly: false, riggersListed: false } });
  assert.equal(kept.title, 'The captain who kept the list'); assert.notEqual(kept.paras.join(), open.paras.join());
  assert.ok(!/undefined|NaN/.test(open.paras.join() + kept.paras.join() + ending(newCampaign()).paras.join()));
});

test('the campaign counts people once, moves on, and survives a save', () => {
  const c = newCampaign(), sc = byId('a1-rescue'), m = crewRun('a1-rescue');
  assert.equal(nextMission(c).id, MISSIONS[0].id);
  c.at = MISSIONS.indexOf(sc);
  record(c, sc, m.result, sc.debrief(m, m.result));
  record(c, sc, m.result, sc.debrief(m, m.result));
  assert.equal(c.saved, 135); assert.equal(c.log.length, 1);
  assert.equal(nextMission(c).id, MISSIONS[MISSIONS.indexOf(sc) + 1].id);
  const box = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } };
  save(box, c);
  assert.deepEqual(Object.keys(box.d), [SAVE_KEY]); assert.ok(SAVE_KEY.startsWith('exuno-noah.'));
  assert.deepEqual(load(box), c);
  box.d[SAVE_KEY] = '{broken'; assert.equal(load(box), null);
});

test('the first lift still carries 2,400 people and the same seed plays the same way', () => {
  const m = crewRun('a3-first-lift');
  assert.equal(m.result.saved, 2400);
  const again = fly(byId('a3-first-lift'));
  assert.equal(again.result.time, m.result.time);
});

test('ship numbers stay in the range the missions were tuned for', () => {
  assert.ok(SPECS.carrier.length >= 350 && SPECS.carrier.length <= 450);
  assert.ok(SPECS.interceptor.fwdAcc > SPECS.raider.fwdAcc, 'the interceptor out-accelerates a raider');
  assert.ok(SPECS.tug.fwdAcc < SPECS.interceptor.fwdAcc && !SPECS.tug.gun, 'the tug is slow and unarmed');
});
