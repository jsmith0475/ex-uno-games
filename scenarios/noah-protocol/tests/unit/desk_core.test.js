// The Noah Protocol: the dossier desk's rules (desk/core). Node's test runner, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newDesk, advance, decide, checkRecord, answerCard, pending, nextDeparture, seatsOf, seatsFor, deskReport, loadDesk, DESK_RULES, DESK_START } from '../../desk/core/desk.js';
import { makeDossier, dossierOptions } from '../../desk/core/dossiers.js';
import { createStubProvider } from '../../core/rendezvous.js';
import { CRAFT_CLASSES } from '../../core/vessels.js';
import { GAME_END, MIN_PER_DAY } from '../../core/time.js';

const prov = createStubProvider();

function play(seed, pick) {
  const d = newDesk({ seed, provider: prov });
  let guard = 0;
  while (!d.ended && guard++ < 5000) {
    advance(d, prov, 720);
    if (d.card) answerCard(d, d.card.options[0].id);
    for (const x of pending(d)) decide(d, x.id, pick(x).id);
  }
  return d;
}
const approveFirst = x => x.options[0];
const denyLast = x => x.options[x.options.length - 1];

test('a new desk starts in January with cases on the desk and a lift planned from a real window', () => {
  const d = newDesk({ seed: 1, provider: prov });
  assert.equal(d.t, DESK_START);
  assert.equal(pending(d).length, 2);
  const dep = nextDeparture(d);
  assert.ok(dep, 'a lift is scheduled');
  assert.equal(dep.provider, 'stub-j2');
  assert.ok(dep.launch > d.t && dep.arrive > dep.launch);
  assert.equal(dep.seats, seatsFor(CRAFT_CLASSES[dep.cls], dep.dv), 'seats follow the window\'s delta-v');
  assert.ok(dep.seats >= 1 && dep.seats <= DESK_RULES.maxSeats);
});

test('seats come from spare delta-v, one per dvPerSeat, capped', () => {
  const b = CRAFT_CLASSES.bulwark;
  assert.equal(seatsFor(b, b.dvMax), 0);
  assert.equal(seatsFor(b, b.dvMax - DESK_RULES.dvPerSeat), 1);
  assert.equal(seatsFor(b, b.dvMax - 3.5 * DESK_RULES.dvPerSeat), 3);
  assert.equal(seatsFor(b, 0), DESK_RULES.maxSeats);
  assert.equal(seatsFor(b, b.dvMax + 50), 0);
});

test('every lift flown docks before its ship leaves and before the Cataclysm', () => {
  const d = play(3, approveFirst);
  for (const dep of d.departures.filter(x => x.status === 'docked' || x.status === 'lost')) {
    const ship = d.ships.find(s => s.id === dep.shipId);
    assert.ok(dep.arrive <= ship.lastSafe, `${dep.id} arrives after ${ship.name} leaves`);
    assert.ok(dep.arrive <= GAME_END);
    assert.ok(dep.dv <= CRAFT_CLASSES[dep.cls].dvMax);
    assert.ok(dep.aboard.length <= seatsOf(dep));
  }
});

test('a whole run ends on 10 August, with a report that accounts for every person', () => {
  for (const seed of [1, 2, 5]) {
    const d = play(seed, approveFirst);
    assert.ok(d.ended);
    assert.ok(['cataclysm', 'overrun'].includes(d.endReason));
    const R = deskReport(d);
    const counted = R.saved.length + R.lost.length + R.died.length + R.denied.length + R.expired.length + R.stranded.length + R.refused.length + R.taken.length;
    assert.equal(counted, Object.keys(d.people).length, 'every person has an end');
    assert.ok(R.cases >= 90 && R.cases <= 180, `cases in a run: ${R.cases}`);
    assert.ok(R.lifts >= 30, `lifts in a run: ${R.lifts}`);
  }
});

test('seats are scarce: approving everyone leaves many approved people with no seat', () => {
  const R = deskReport(play(2, approveFirst));
  assert.ok(R.stranded.length > 40, `stranded ${R.stranded.length}`);
  assert.ok(R.saved.length > 80);
});

test('denying everyone saves nobody', () => {
  const R = deskReport(play(2, denyLast));
  assert.equal(R.saved.length, 0);
});

test('decisions are final', () => {
  const d = newDesk({ seed: 4, provider: prov });
  const x = pending(d)[0];
  decide(d, x.id, x.options[0].id);
  assert.throws(() => decide(d, x.id, x.options[0].id), /closed/);
  assert.throws(() => checkRecord(d, prov, x.id), /closed/);
});

test('approved people board in order, up to the lift\'s seats', () => {
  const d = newDesk({ seed: 6, provider: prov });
  for (const x of pending(d)) decide(d, x.id, x.options[0].id);
  const line = [...d.queue];
  const dep = nextDeparture(d);
  advance(d, prov, dep.launch - d.t + 1);
  const n = Math.min(line.length, seatsOf(dep));
  const boarded = dep.aboard;
  assert.ok(boarded.length <= n);
  for (const id of boarded) assert.ok(line.indexOf(id) < n + 3, 'boarding follows the line');
});

test('an unanswered case is turned away when its time runs out', () => {
  const d = newDesk({ seed: 8, provider: prov });
  const x = pending(d)[0];
  advance(d, prov, DESK_RULES.expireMin + 60);
  assert.equal(x.status, 'expired');
  for (const p of x.people) assert.equal(d.people[p.id].fate, 'expired');
});

test('a record check costs six hours and reveals what the form hides', () => {
  const d = newDesk({ seed: 9, provider: prov });
  d.nextDossierAt = Infinity;
  let x = null;
  for (let i = 0; i < 400 && !x; i++) { const c = makeDossier(d, 900 + i); if (c.hidden && c.hidden.kind === 'fraud') x = c; }
  assert.ok(x, 'found a case with a bought qualification');
  x.status = 'pending'; x.expires = d.t + 5 * MIN_PER_DAY;
  for (const p of x.people) { p.fate = 'pending'; d.people[p.id] = p; }
  d.dossiers.push(x);
  const t0 = d.t;
  const text = checkRecord(d, prov, x.id);
  assert.equal(d.t, t0 + DESK_RULES.checkMin);
  assert.equal(text, x.hidden.find);
  assert.deepEqual(x.people[0].tags, [], 'the false skill is struck');
});

test('unchecked hidden problems follow the person to the fleet', () => {
  const d = newDesk({ seed: 10, provider: prov });
  let x = null;
  for (let i = 0; i < 400 && !x; i++) { const c = makeDossier(d, 900 + i); if (c.hidden && c.hidden.kind === 'fraud') x = c; }
  x.status = 'pending'; for (const p of x.people) { p.fate = 'pending'; d.people[p.id] = p; }
  d.dossiers.push(x);
  decide(d, x.id, x.options[0].id);
  assert.equal(d.people[x.people[0].id].fraud, true);
});

test('cases always offer a deny or file choice, and household cases can be split', () => {
  const d = newDesk({ seed: 11, provider: prov });
  let households = 0;
  for (let i = 0; i < 300; i++) {
    const x = makeDossier(d, 1000 + i);
    const opts = dossierOptions(x);
    assert.ok(opts.length >= 2);
    if (!x.noSeat) assert.ok(opts.some(o => o.take.length === 0), `${x.arc} has no deny`);
    for (const o of opts) for (const k of o.take) assert.ok(k >= 0 && k < x.people.length);
    if (x.people.length > 1 && opts.some(o => o.take.length > 0 && o.take.length < x.people.length)) households++;
    assert.ok(!/\{\w+\}/.test(x.text.replace('{deniedOn}', '')), 'no unfilled slot');
  }
  assert.ok(households > 20);
});

test('a requisition card stops the clock; refusing takes the escort off the next lift', () => {
  const d = newDesk({ seed: 12, provider: prov });
  let r;
  for (let i = 0; i < 400; i++) { r = advance(d, prov, 720); if (r.stopped) break; for (const x of pending(d)) decide(d, x.id, x.options[x.options.length - 1].id); }
  assert.equal(r.stopped, 'card');
  assert.equal(d.card.kind, 'requisition');
  const t = d.t;
  assert.equal(advance(d, prov, 600).stopped, 'card');
  assert.equal(d.t, t, 'clock held while the card is open');
  answerCard(d, 'refuse');
  assert.equal(d.card, null);
  const dep = nextDeparture(d);
  if (dep) assert.equal(dep.escort, false); else assert.equal(d.noEscortNext, true);
});

test('too much exposure overruns the site and ends the run early', () => {
  const d = newDesk({ seed: 13, provider: prov });
  d.exposure = DESK_RULES.exposureOverrun + 5;
  advance(d, prov, 60);
  assert.ok(d.ended);
  assert.equal(d.endReason, 'overrun');
});

test('the same seed plays the same run, and a saved desk round-trips through JSON', () => {
  const a = play(21, approveFirst), b = play(21, approveFirst);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  const mid = newDesk({ seed: 22, provider: prov });
  advance(mid, prov, 20 * MIN_PER_DAY);
  const copy = loadDesk(JSON.stringify(mid));
  advance(mid, prov, 10 * MIN_PER_DAY); advance(copy, prov, 10 * MIN_PER_DAY);
  assert.equal(JSON.stringify(mid), JSON.stringify(copy));
  assert.throws(() => loadDesk('{"version":0}'), /another version/);
});

test('practice desk: no cases or events arrive by themselves, nothing expires, fixed cases are fixed', async () => {
  const { addCase } = await import('../../desk/core/desk.js');
  const d = newDesk({ seed: 1, provider: prov, tutorial: true });
  assert.equal(pending(d).length, 0);
  const liar = addCase(d, { arc: 'liar', hidden: true });
  assert.equal(liar.hidden.kind, 'fraud', 'forced hidden problem');
  const clean = addCase(d, { arc: 'liar', hidden: false });
  assert.equal(clean.hidden, null);
  const nurse = addCase(d, { arc: 'routine', role: 'nurse', alone: true, hidden: false });
  assert.equal(nurse.people.length, 1); assert.equal(nurse.people[0].role, 'nurse'); assert.equal(nurse.hidden, null);
  const dep = nextDeparture(d);
  assert.ok(dep.launch >= DESK_START + MIN_PER_DAY, 'first practice lift waits a day');
  advance(d, prov, 20 * MIN_PER_DAY);
  assert.equal(d.card, null, 'no events');
  assert.equal(pending(d).length, 3, 'nothing new, nothing expired');
});
