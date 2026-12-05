// The Noah Protocol: the evacuation loop (plan, lift, turn round, re-plan, choose), lists, vessels and the clock.
// Runs against the stub rendezvous provider; the physics of that stub is checked separately in tests/verify/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, step, liftOptions, planLift, cancelLift, setAllStanding, setStanding, choose, pendingCard, summary,
  loadGame, freeBerths, craftOf, shipOf, siteOf, liftOf, ferry } from '../../game/core/game.js';
import { createStubProvider } from '../../game/core/rendezvous.js';
import { GAME_END, isoToMin, fmtDate, fmtDur } from '../../game/core/time.js';
import { loadPlan, listOutcome, LISTS } from '../../game/core/lists.js';
import { CRAFT_CLASSES, START_CRAFT, START_SHIPS, VESSEL_FICTION_NOTE } from '../../game/core/vessels.js';
import { EVENT_FICTION_NOTE } from '../../game/core/events.js';
import { LIFT_SITES, FLEET_ORBITS } from '../../exuno/world/places.js';

const P = createStubProvider();
const fresh = (seed = 1) => newGame({ seed, sites: LIFT_SITES, orbits: FLEET_ORBITS });
function playOut(g, pick = c => c.options[0].id) {
  let cards = 0;
  while (!g.ended) { const r = step(g, P, 1440); if (r.stopped === 'card') { const c = pendingCard(g); choose(g, c.id, pick(c)); cards++; } }
  return cards;
}

test('clock: starts 1 Jan 2097 and ends on the canon date of the Second Great Cataclysm', () => {
  assert.equal(fmtDate(0), '01 Jan 2097');
  assert.equal(fmtDate(GAME_END), '10 Aug 2097');
  assert.equal(GAME_END, isoToMin('2097-08-10T00:00:00Z'));
  assert.equal(fmtDur(90), '1 h 30 min');
});

test('new game: every site, ship and craft is in place and the world data is used', () => {
  const g = fresh();
  assert.equal(g.sites.length, LIFT_SITES.length);
  assert.deepEqual(g.sites.map(s => s.name), LIFT_SITES.map(s => s.name));
  assert.equal(g.ships.length, START_SHIPS.length);
  assert.equal(g.craft.length, START_CRAFT.length);
  for (const c of g.craft) assert.ok(siteOf(g, c.siteId), c.id + ' at a real site');
  for (const s of g.ships) assert.ok(FLEET_ORBITS.some(o => o.id === s.orbitId));
  assert.equal(g.pools.A + g.pools.B + g.pools.C, LISTS.reduce((n, l) => n + l.start, 0));
});

test('plan: windows come from the provider, respect the craft dv, and a lift can be planned and cancelled', () => {
  const g = fresh();
  const ws = liftOptions(g, P, 'L-11', 'hrt-meridian');
  assert.ok(ws.length >= 4, 'Kourou sees Holding Low at least twice a day');
  assert.ok(ws.every(w => w.launch >= g.t && w.dv.total > 9000));
  const ok = ws.find(w => w.ok);
  const lift = planLift(g, P, { craftId: 'L-11', shipId: 'hrt-meridian', window: ok });
  assert.equal(lift.status, 'planned'); assert.equal(craftOf(g, 'L-11').liftId, lift.id);
  assert.throws(() => planLift(g, P, { craftId: 'L-11', shipId: 'hrt-meridian', window: ok }), /already/);
  assert.equal(freeBerths(g, shipOf(g, 'hrt-meridian')), 30000 - CRAFT_CLASSES.lark.pax);
  assert.ok(cancelLift(g, lift.id)); assert.equal(craftOf(g, 'L-11').liftId, null);
});

test('plan: a site far above the orbit is refused with the reason (Bulwark at Cape Canaveral to Holding Low)', () => {
  const g = fresh();
  const ws = liftOptions(g, P, 'B-07', 'hrt-meridian');
  assert.ok(ws.length > 0 && ws.every(w => !w.ok && /m\/s/.test(w.why)), 'plane change too costly');
  assert.ok(ws.every(w => w.pass === 'plane-change'));
});

test('lift and turn round: planned -> ascending -> phasing -> docked -> returning -> done, people aboard, craft refits', () => {
  const g = fresh();
  const w = liftOptions(g, P, 'L-11', 'hrt-meridian').find(x => x.ok);
  const l = planLift(g, P, { craftId: 'L-11', shipId: 'hrt-meridian', window: w });
  const seen = new Set();
  while (l.status !== 'done' && g.t < 20 * 1440) {
    const r = step(g, P, 10);
    if (r.stopped === 'card') { const c = pendingCard(g); choose(g, c.id, c.options[1].id); }
    seen.add(l.status);
    if (l.status === 'lost' || l.status === 'scrubbed') break;
  }
  if (l.status === 'lost') return; // a 1 in 250 loss roll is allowed by the rules; seed 1 does not hit it here
  assert.deepEqual([...seen].filter(s => s !== 'planned'), ['ascending', 'phasing', 'docked', 'returning', 'done']);
  const n = l.pax.A + l.pax.B + l.pax.C;
  assert.equal(n, CRAFT_CLASSES.lark.pax);
  assert.equal(shipOf(g, 'hrt-meridian').aboard, n);
  const c = craftOf(g, 'L-11');
  assert.ok(c.status === 'turnround' || c.status === 'ready');
  assert.ok(l.touchdown > l.undock && l.undock > l.window.arrive);
});

test('loading orders: each spends seats differently, and nobody is loaded twice', () => {
  const pools = { A: 1000, B: 1000, C: 1000 };
  assert.deepEqual(loadPlan(120, 'skills', pools), { A: 120, B: 0, C: 0 });
  const h = loadPlan(130, 'households', pools);
  assert.equal(h.A + h.B + h.C, 130); assert.ok(Math.abs(h.B - h.A * 1.6) <= 2);
  const b = loadPlan(120, 'ballot', pools);
  assert.equal(b.C, 40); assert.equal(b.A + b.B + b.C, 120);
  assert.deepEqual(loadPlan(50, 'skills', { A: 10, B: 10, C: 100 }), { A: 10, B: 10, C: 30 });
  assert.deepEqual(pools, { A: 1000, B: 1000, C: 1000 }, 'pure');
  assert.equal(listOutcome({ A: 100, B: 60, C: 0 }).dependantsLeftBehind, 100);
});

test('re-plan: an Interloper move voids planned lifts to that ship, tells the player, and asks a choice', () => {
  const g = fresh();
  const ev = g.script.find(e => e.kind === 'perturb');
  setAllStanding(g, true);
  let card = null;
  while (g.t < ev.t + 60) { const r = step(g, P, 60); if (r.stopped === 'card') { const c = pendingCard(g); if (c.kind === 'shipmove') { card = c; break; } choose(g, c.id, c.options[1].id); } }
  assert.ok(card, 'a ship-move card');
  const ship = shipOf(g, card.shipId);
  assert.ok(ship.rev >= 1 && ship.orbit.epochMin > 0);
  assert.ok(g.log.some(e => /Interloper/.test(e.text) && /scripted, not computed/.test(e.text)));
  assert.ok(g.lifts.every(l => !(l.shipId === ship.id && l.status === 'planned' && l.rev !== ship.rev)));
  choose(g, card.id, 'return');
  assert.ok(ship.offStationUntil > g.t);
  assert.equal(ship.orbit.epochMin, 0, 'home orbit keeps its own epoch');
});

test('choose: cards hold the clock until answered', () => {
  const g = fresh();
  const draftT = g.script.find(e => e.card === 'draft').t;
  for (let i = 0; i < 400; i++) {
    const r = step(g, P, 1440);
    const c = pendingCard(g);
    if (r.stopped === 'card' && c.kind === 'draft') break;
    if (c) choose(g, c.id, c.options[c.options.length - 1].id);
  }
  assert.equal(pendingCard(g).kind, 'draft');
  const t = g.t;
  assert.ok(t >= draftT);
  assert.equal(step(g, P, 1440).stopped, 'card'); assert.equal(g.t, t, 'clock held');
  const larks = g.craft.filter(c => c.cls === 'lark' && c.status !== 'lost').length;
  choose(g, pendingCard(g).id, 'comply');
  assert.equal(g.craft.filter(c => c.cls === 'lark' && c.status !== 'lost' && !c.requisition).length, larks - 2);
});

test('ferry: a ready craft moves to another site after the stated hop', () => {
  const g = fresh();
  assert.ok(ferry(g, 'L-11', 'lift-02'));
  assert.equal(craftOf(g, 'L-11').status, 'ferry');
  step(g, P, 15 * 60);
  assert.equal(craftOf(g, 'L-11').siteId, 'lift-02');
});

test('whole game on standing orders: ends 10 Aug 2097, books balance, nobody counted twice', () => {
  const g = fresh(3);
  setAllStanding(g, true);
  playOut(g, c => c.options[1].id);
  const s = summary(g);
  assert.ok(s.ended && g.t === GAME_END);
  assert.ok(s.saved > 50000, `saved ${s.saved}`);
  assert.equal(s.saved, s.aboard);
  assert.ok(s.saved <= s.berths);
  for (const ship of g.ships) { assert.equal(ship.status, 'departed'); assert.ok(ship.aboard <= ship.berths, ship.name); }
  const start = LISTS.reduce((n, l) => n + l.start, 0);
  assert.equal(start, s.namesLeft + s.saved + s.lostPax + s.stranded, 'every name is left, saved, lost or stranded');
  assert.ok(s.saved < start, 'more names than seats');
});

test('same seed, same choices: identical game; a save restores exactly', () => {
  const a = fresh(7), b = fresh(7);
  setAllStanding(a, true); setAllStanding(b, true);
  for (let i = 0; i < 40; i++) { step(a, P, 1440); step(b, P, 1440); for (const g of [a, b]) { const c = pendingCard(g); if (c) choose(g, c.id, c.options[0].id); } }
  assert.deepEqual(summary(a), summary(b));
  const c = loadGame(JSON.stringify(a));
  step(a, P, 5 * 1440); step(c, P, 5 * 1440);
  assert.deepEqual(summary(a), summary(c));
  assert.throws(() => loadGame({ version: 0 }), /version/);
});

test('fiction is labelled in the data the screens show', () => {
  assert.match(VESSEL_FICTION_NOTE, /fiction/i); assert.match(VESSEL_FICTION_NOTE, /not Ex Uno canon/);
  assert.match(EVENT_FICTION_NOTE, /not computed/);
  assert.ok(P.isStub); assert.match(P.label, /No Interloper/);
  for (const k of Object.values(CRAFT_CLASSES)) assert.equal(k.status, 'default');
});
