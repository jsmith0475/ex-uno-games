// The Noah Protocol: choices that come back (desk.js follow-ups) and the case types added with them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newDesk, advance, decide, answerCard, addCase, pending, deskReport, loadDesk } from '../../desk/core/desk.js';
import { dossierOptions } from '../../desk/core/dossiers.js';
import { createStubProvider } from '../../core/rendezvous.js';
import { MIN_PER_DAY } from '../../core/time.js';

const prov = createStubProvider();
const NEW_ARCS = ['sister', 'teacher', 'impostor', 'climate', 'dying', 'pilot', 'veteran', 'gold', 'teen', 'tuner'];
const denyOf = x => x.options[x.options.length - 1].id;

// A real desk (follow-ups on) with one fixed case put on it now.
function deskWith(seed, arc, force = {}) {
  const d = newDesk({ seed, provider: prov });
  for (const x of pending(d)) decide(d, x.id, denyOf(x));
  d.followups = []; // only the follow-ups this test schedules
  return { d, dos: addCase(d, { arc, ...force }) };
}
// Run the clock, denying every other new case and answering other cards with their first option, until stop(d)
// gives something.
function runUntil(d, stop) {
  for (let i = 0; i < 1500 && !d.ended; i++) {
    const r = stop(d); if (r) return r;
    advance(d, prov, 240);
    if (d.card && !stop(d)) answerCard(d, d.card.options[0].id);
    for (const x of pending(d)) if (!x.followup) decide(d, x.id, denyOf(x));
  }
  return stop(d);
}

test('a favour schedules an ORC audit card, 20 to 45 days later; telling the truth takes a seat back', () => {
  const { d, dos } = deskWith(31, 'senator');
  decide(d, dos.id, 'favour');
  const f = d.followups.find(x => x.key === 'audit');
  assert.ok(f, 'audit scheduled');
  assert.equal(f.about, dos.id);
  assert.ok(f.t >= d.t + 20 * MIN_PER_DAY && f.t <= d.t + 45 * MIN_PER_DAY);
  const card = runUntil(d, x => x.card && x.card.kind === 'followup' && x.card.key === 'audit' && x.card);
  assert.ok(card, 'the audit card opened');
  assert.ok(d.t >= f.t, 'not before its date');
  assert.ok(card.options.length >= 2 && card.options.every(o => o.id && o.label && o.note));
  assert.equal(advance(d, prov, 600).stopped, 'card', 'the clock holds under it');
  answerCard(d, 'truth');
  assert.equal(d.card, null);
  assert.ok(d.favour < 0, 'a review seat is owed back');
  assert.ok(deskReport(d).cameBack.some(t => /truth/.test(t)), 'the end report remembers');
});

test('the deserter: the Navy comes for her, and handing her over takes her out of the line', () => {
  const { d, dos } = deskWith(32, 'deserter');
  decide(d, dos.id, 'all');
  const lt = dos.people[0];
  const f = d.followups.find(x => x.key === 'navy' && x.person === lt.id);
  assert.ok(f);
  const card = runUntil(d, x => (x.card && x.card.key === 'navy' && x.card) || (f.done && 'done'));
  assert.ok(card, 'the Navy came');
  if (card !== 'done') {
    answerCard(d, 'hand');
    assert.equal(lt.fate, 'taken');
    assert.ok(!d.queue.includes(lt.id));
    assert.ok(deskReport(d).taken.includes(lt));
  } else assert.ok(['taken', 'lost', 'died'].includes(lt.fate), `fate ${lt.fate}`);
});

test('a denied gate guard sells the rota: a log line, a record, exposure', () => {
  const { d, dos } = deskWith(33, 'guard');
  decide(d, dos.id, 'deny');
  const f = d.followups.find(x => x.key === 'rota');
  assert.ok(f);
  runUntil(d, () => f.done);
  assert.equal(f.result, 'fired');
  assert.ok(d.log.some(l => /sold the guard rota/.test(l.text)));
  assert.ok(d.record.some(r => /rota/.test(r.text)));
});

test('a split orphan pair: the sibling left behind comes back as a new case about the earlier one', () => {
  const { d, dos } = deskWith(34, 'orphans');
  decide(d, dos.id, 'old');
  const left = dos.people[1];
  assert.equal(left.fate, 'denied');
  const back = runUntil(d, x => x.dossiers.find(y => y.followup === 'sibling'));
  assert.ok(back, 'the case came back');
  assert.equal(back.people[0], left, 'the same person, not a new one');
  assert.equal(back.about, dos.id);
  assert.equal(back.aboutRef, dos.ref);
  assert.ok(back.text.includes(left.given) && back.text.includes(dos.people[0].given));
  assert.ok(!/\{\w+\}/.test(back.text), 'date filled in');
  assert.equal(left.fate, 'pending');
  decide(d, back.id, 'approve');
  assert.equal(left.fate, 'approved');
  assert.ok(d.queue.includes(left.id));
});

test('a father approved instead of his daughter, and children without their parents: both come back', () => {
  const s = deskWith(35, 'swap');
  decide(s.d, s.dos.id, 'father');
  const girl = runUntil(s.d, x => x.dossiers.find(y => y.followup === 'daughter'));
  assert.ok(girl && girl.people[0] === s.dos.people[1]);
  for (const o of girl.options) for (const k of o.take) assert.ok(k < girl.people.length);
  const r = deskWith(36, 'refugees');
  decide(r.d, r.dos.id, 'kids');
  const par = runUntil(r.d, x => x.dossiers.find(y => y.followup === 'parents'));
  assert.ok(par, 'the parents came back');
  assert.deepEqual(par.people, r.dos.people.slice(0, 2));
  assert.ok(par.options.some(o => o.take.length === 1) && par.options.some(o => o.take.length === 0));
});

test('hidden outcomes: an unchecked violent convict causes an incident aboard; a checked one does not', () => {
  const a = deskWith(37, 'convict', { hidden: true });
  decide(a.d, a.dos.id, a.dos.options[0].id);
  assert.ok(a.d.followups.some(x => x.key === 'incident'));
  const b = deskWith(37, 'convict', { hidden: true });
  b.dos.checked = true;
  decide(b.d, b.dos.id, b.dos.options[0].id);
  assert.ok(!b.d.followups.some(x => x.key === 'incident'));
  const f = a.d.followups.find(x => x.key === 'incident');
  runUntil(a.d, () => f.done);
  const p = a.dos.people[0];
  if (p.fate === 'saved') assert.ok(a.d.record.some(r => r.text.includes(p.family)));
  else assert.ok(f.result === 'skipped' || !f.done);
});

test('more choices that come back, each from the right decision', () => {
  const want = { ballot: ['deny', 'protest'], clerk: ['approve', 'clerks'], journalist: ['all', 'fleetLetter'], pilot: ['keep', 'pilot'],
    sister: ['deny', 'sisterLetter'], teen: ['approve', 'birth'], dying: ['girl', 'dying'], teacher: ['all', 'school'] };
  for (const [arc, [opt, key]] of Object.entries(want)) {
    const { d, dos } = deskWith(38, arc);
    decide(d, dos.id, opt);
    assert.ok(d.followups.some(x => x.key === key), `${arc}/${opt} schedules ${key}`);
    const other = deskWith(38, arc);
    decide(other.d, other.dos.id, other.dos.options.find(o => o.id !== opt).id);
    assert.ok(!other.d.followups.some(x => x.key === key), `${arc}: another choice does not schedule ${key}`);
  }
  const { d, dos } = deskWith(39, 'clerk');
  decide(d, dos.id, 'approve');
  const lie = d.lieChance;
  const f = d.followups.find(x => x.key === 'clerks');
  runUntil(d, () => f.done);
  assert.ok(d.lieChance > lie, 'more false forms');
});

test('follow-ups survive a JSON save and load, open card included', () => {
  const { d, dos } = deskWith(40, 'senator');
  decide(d, dos.id, 'favour');
  advance(d, prov, 2 * MIN_PER_DAY);
  const copy = loadDesk(JSON.stringify(d));
  assert.deepEqual(copy.followups, d.followups);
  runUntil(d, x => x.card && x.card.key === 'audit');
  runUntil(copy, x => x.card && x.card.key === 'audit');
  assert.ok(d.card && d.card.key === 'audit');
  assert.equal(JSON.stringify(copy), JSON.stringify(d), 'same run after load');
  const again = loadDesk(JSON.stringify(d));
  answerCard(d, 'lie'); answerCard(again, 'lie');
  assert.equal(JSON.stringify(again), JSON.stringify(d));
  // A save from before follow-ups existed still loads and runs.
  const old = JSON.parse(JSON.stringify(d)); delete old.followups; delete old.nextFollow; delete old.record;
  const o = loadDesk(old);
  assert.deepEqual(o.followups, []);
  advance(o, prov, MIN_PER_DAY);
});

test('the practice desk schedules no follow-ups', () => {
  const d = newDesk({ seed: 1, provider: prov, tutorial: true });
  const picks = { senator: 'favour', deserter: 'all', orphans: 'old', guard: 'deny', journalist: 'all', ballot: 'deny' };
  for (const [arc, opt] of Object.entries(picks)) decide(d, addCase(d, { arc, hidden: false }).id, opt);
  assert.equal(d.followups.length, 0);
  advance(d, prov, 60 * MIN_PER_DAY);
  assert.equal(d.card, null);
});

test('new case types: a deny choice, valid seats, notes, no em-dash, fixed pronouns', () => {
  const d = newDesk({ seed: 41, provider: prov, tutorial: true });
  // The impostor borrows the name of someone already saved.
  const saved = addCase(d, { arc: 'routine', role: 'nurse', alone: true, hidden: false }).people[0];
  saved.fate = 'saved'; saved.dep = 'LFT-001';
  for (const arc of NEW_ARCS) for (const hidden of [false, true]) {
    const x = addCase(d, { arc, hidden });
    assert.equal(x.arc, arc);
    const opts = dossierOptions(x);
    assert.ok(opts.length >= 2, arc);
    assert.ok(opts.some(o => o.take.length === 0), `${arc} has a deny`);
    for (const o of opts) {
      assert.ok(o.note && o.label, `${arc}/${o.id} says what it costs`);
      for (const k of o.take) assert.ok(Number.isInteger(k) && k >= 0 && k < x.people.length, `${arc}/${o.id} take ${k}`);
    }
    assert.ok(!/\{\w+\}/.test(x.text), `${arc}: no unfilled slot`);
    assert.ok(!/—/.test(x.text + opts.map(o => o.note + o.label).join(' ')), `${arc}: no em-dash`);
    for (const p of x.people) assert.ok(p.sex === 'f' || p.sex === 'm');
  }
  const first = arc => d.dossiers.find(x => x.arc === arc).people[0];
  for (const arc of ['sister', 'climate', 'veteran', 'teen']) assert.equal(first(arc).sex, 'f', arc);
  for (const arc of ['teacher', 'dying', 'pilot', 'gold', 'tuner']) assert.equal(first(arc).sex, 'm', arc);
  const imp = d.dossiers.filter(x => x.arc === 'impostor');
  assert.ok(imp.every(x => x.people[0].given === saved.given && x.people[0].family === saved.family && x.people[0].sex === saved.sex));
  assert.ok(imp.some(x => x.hidden && x.hidden.kind === 'fraud' && x.hidden.find.includes('LFT-001')), 'forced: the check finds the real one');
  assert.ok(imp.some(x => !x.hidden));
});

test('balance: seeds 1 to 5 keep their length and their lifts, and follow-ups fire in every run', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const d = newDesk({ seed, provider: prov });
    let k = seed;
    for (let g = 0; g < 5000 && !d.ended; g++) {
      advance(d, prov, 720);
      if (d.card) answerCard(d, d.card.options[(k++) % d.card.options.length].id);
      for (const x of pending(d)) decide(d, x.id, x.options[(k++ * 7) % x.options.length].id);
    }
    const R = deskReport(d);
    assert.ok(R.cases >= 100 && R.cases <= 180, `seed ${seed}: ${R.cases} cases`);
    assert.ok(R.lifts >= 30, `seed ${seed}: ${R.lifts} lifts`);
    assert.ok(R.followupsFired >= 2, `seed ${seed}: ${R.followupsFired} follow-ups`);
    const counted = R.saved.length + R.lost.length + R.died.length + R.denied.length + R.expired.length + R.stranded.length + R.refused.length + R.taken.length;
    assert.equal(counted, Object.keys(d.people).length, 'every person has an end');
  }
});
