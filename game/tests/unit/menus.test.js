// The title-screen extras: kept stories, the reading pages, and the live numbers on the science page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Mission } from '../../js/sim/mission.js';
import { MISSIONS, ACTS, newCampaign, load, save, kept, keep, recall, dropKept, KEPT_KEY, KEPT_MAX } from '../../js/story/campaign.js';
import { historyHtml, scienceHtml, liveNumbers, liveHtml, fleetHtml, FLEET } from '../../js/ui/pages.js';
import { INTROS, introFor } from '../../js/story/intros.js';
import { circularSpeed } from '../../js/physics/orbit.js';
import { GM_EARTH } from '../../js/physics/earth.js';

const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), keys: () => [...m.keys()] }; };

test('a story can be kept, recalled and erased, and the copy does not change with the original', () => {
  const s = store(), c = newCampaign();
  c.at = 3; c.saved = 1200; c.log = ['a', 'b', 'c']; c.flags.data = 'open';
  save(s, c);
  assert.equal(keep(s, c, '2026-01-01T00:00:00Z').length, 1);
  c.at = 9; c.flags.data = 'sealed'; save(s, c);
  const back = recall(s, 0);
  assert.equal(back.at, 3); assert.equal(back.flags.data, 'open');
  assert.equal(load(s).at, 3, 'the recalled story becomes the story in progress');
  assert.equal(dropKept(s, 0).length, 0);
  assert.equal(recall(s, 0), null);
  assert.ok(s.keys().every(k => k.startsWith('exuno-noah.')), 'only our own storage names');
  assert.ok(KEPT_KEY.startsWith('exuno-noah.'));
});

test('only the newest kept stories stay, newest first, and a damaged store reads as empty', () => {
  const s = store(), c = newCampaign();
  for (let i = 0; i < KEPT_MAX + 3; i++) { c.at = i; keep(s, c, `2026-01-0${i + 1}T00:00:00Z`); }
  const k = kept(s);
  assert.equal(k.length, KEPT_MAX); assert.equal(k[0].camp.at, KEPT_MAX + 2);
  s.setItem(KEPT_KEY, '{not json'); assert.deepEqual(kept(s), []);
});

test('the reading pages name every act and say what is invented', () => {
  const h = historyHtml(ACTS), sc = scienceHtml();
  for (const a of ACTS) assert.ok(h.includes(a.title));
  assert.match(h, /Jon Hill/); assert.match(h, /placeholders/i);
  assert.match(sc, /id="live"/); assert.match(sc, /Yoshida/); assert.match(sc, /WHAT IS FICTION/);
  assert.ok(!/<script|<img|https?:/i.test(h + sc), 'no scripts, pictures or outside links');
});

test('the fleet codex shows every ship, each tied to the story, from a real builder', () => {
  const h = fleetHtml();
  assert.ok(FLEET.length >= 6, 'the fleet has a full roster');
  for (const f of FLEET) {
    assert.match(f.m, /^[a-z]+$/, `${f.m} is a plain builder key`);   // the engine renders this kind; the e2e proves it loads
    assert.ok(h.includes(f.name), `the page names ${f.name}`);
    assert.ok(f.desc.length > 40 && f.role.length > 40, `${f.name} has a description and a story role`);
  }
  assert.match(h, /models\.html\?m=/);          // the live viewer, drawn from the engine
  assert.match(h, /Jon Hill/); assert.match(h, /placeholder/i);
  assert.ok(!/<script|<img|https?:/i.test(h), 'no scripts, pictures or outside links');
});

test('each act opens with an intro keyed to that act\'s first mission, with a fallback line', () => {
  // the first mission of each act, in order
  const firsts = [1, 2, 3, 4].map(a => MISSIONS.find(m => m.act === a));
  assert.equal(INTROS.length, 4);
  for (const m of firsts) {
    const info = introFor(m.id);
    assert.ok(info, `${m.id} (first of act ${m.act}) has an intro`);
    assert.equal(info.act, m.act);
    assert.match(info.key, /^[a-z0-9-]+$/);              // the bundled clip media/intros/<key>.mp4
    assert.ok(info.line.length > 60, 'a narration line to fall back on if the clip is missing');
    assert.ok(info.flag, 'a flag so the intro plays once per campaign');
  }
  // a mid-act mission has no intro
  assert.equal(introFor('a2-ice-from-the-moon'), null);
  // every intro points at a real mission
  for (const i of INTROS) assert.ok(MISSIONS.some(m => m.id === i.id), `${i.id} is a real mission`);
});

test('the live numbers on the science page agree with the physics', () => {
  const m = new Mission(MISSIONS[0], { seed: 7, story: {} });
  const n = liveNumbers(m);
  const r = Math.hypot(...m.player.pos);
  assert.ok(n.alt > 150 && n.alt < 60000, 'height ' + n.alt);
  assert.ok(Math.abs(n.vc - circularSpeed(r)) < 1e-6);
  assert.ok(Math.abs(n.vesc / n.vc - Math.SQRT2) < 1e-9, 'escape speed is root two times circular speed');
  assert.ok(Math.abs(n.gE - GM_EARTH / (r * r)) < 1e-9);
  assert.ok(n.moon > 3.4e5 && n.moon < 4.2e5, 'Moon distance ' + n.moon);
  assert.ok(n.sun > 1.45e8 && n.sun < 1.53e8, 'Sun distance ' + n.sun);
  assert.ok(n.gMoon > 0 && n.gMoon < n.gE * 1e-3 && n.gSun > 0 && n.gSun < n.gE * 1e-3, 'the tides are small near the Earth');
  if (n.period) assert.ok(n.period > 85 && n.period < 2000, 'period ' + n.period);
  assert.match(liveHtml(n), /minutes|not a closed orbit/);
});

test('the ice comes down year by year and reaches each lift site by the day it is used', async () => {
  const { iceLat, lightsAt } = await import('../../js/story/freeze.js');
  assert.equal(iceLat('2089-04-02'), 66); assert.equal(lightsAt('2089-04-02'), 1);
  let last = 90, lastL = 2;
  for (const m of MISSIONS) { const i = iceLat(m.date), l = lightsAt(m.date); assert.ok(i <= last + 1e-9 && l <= lastL + 1e-9, m.id); last = i; lastL = l; }
  assert.ok(iceLat('2097-08-10') < 30 && lightsAt('2097-08-10') < 0.3);
  // sites named for ice (shelf, front) are at the ice edge on their day, within the ragged margin the picture uses
  for (const m of MISSIONS) { const s = m.place && m.place.site; if (s && /Ice/.test(s.name)) assert.ok(Math.abs(s.lat - iceLat(m.date)) < 6, `${s.name}: ${s.lat} vs ${iceLat(m.date).toFixed(1)}`); }
});

test("what's new shows unseen updates on launch, respects whatsnew=0/1, and marks seen", async () => {
  const { RELEASES, SEEN_KEY, unseenReleases, shouldShowWhatsNew, markWhatsNewSeen, whatsNewHtml } = await import('../../js/ui/whatsnew.js');
  assert.ok(SEEN_KEY.startsWith('exuno-noah.'));
  assert.ok(RELEASES.length >= 1);
  assert.equal(unseenReleases(null).length, RELEASES.length);
  assert.equal(unseenReleases(RELEASES[0].id).length, 0);
  const s = store();
  assert.equal(shouldShowWhatsNew('', s), true);
  assert.equal(shouldShowWhatsNew('?whatsnew=0', s), false);
  markWhatsNewSeen(s);
  assert.equal(shouldShowWhatsNew('', s), false);
  assert.equal(shouldShowWhatsNew('?whatsnew=1', s), true);
  const html = whatsNewHtml({ unseen: [RELEASES[0]], onLaunch: true });
  assert.match(html, /What's New/);
  assert.match(html, /CONTINUE TO GAME/);
  assert.ok(!/<script|<img|https?:/i.test(html), 'no scripts, pictures or outside links');
});
