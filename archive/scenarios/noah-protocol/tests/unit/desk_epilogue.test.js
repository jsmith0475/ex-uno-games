// The Noah Protocol: the end of a run. The epilogue (desk/core/epilogue.js), the history of past runs
// (desk/core/history.js) and which sounds a desk's changes call for (desk/ui/sound.js, the pure part).
import test from 'node:test';
import assert from 'node:assert/strict';
import { newDesk, advance, decide, answerCard, checkRecord, pending, deskReport } from '../../desk/core/desk.js';
import { deskEpilogue, epFacts, epTone, EP_TONES, EP_RULES } from '../../desk/core/epilogue.js';
import { hsEntry, hsAdd, hsParse, HS_CAP } from '../../desk/core/history.js';
import { sndCreate, sndDiff } from '../../desk/ui/sound.js';
import { createStubProvider } from '../../core/rendezvous.js';

const prov = createStubProvider();

function play(seed, pick, { check = false } = {}) {
  const d = newDesk({ seed, provider: prov });
  for (let g = 0; !d.ended && g < 5000; g++) {
    advance(d, prov, 720);
    if (d.card) answerCard(d, d.card.options[0].id);
    for (const x of pending(d)) {
      if (d.ended) break;
      if (check && !x.noSeat && !x.checked) { checkRecord(d, prov, x.id); if (d.card) answerCard(d, d.card.options[0].id); }
      if (x.status === 'pending' && !d.ended) decide(d, x.id, pick(x, d).id);
    }
  }
  return d;
}
const clean = x => x.options.find(o => !(o.fx && (o.fx.corruption || o.fx.favour))) || x.options[0];
const deny = x => x.options[x.options.length - 1];
const STYLES = {
  // Approves everyone and takes every favour and every bribe.
  greedy: x => x.options[0],
  // Approves everyone, honestly: far more than the seats.
  kind: clean,
  // Turns everyone away.
  closed: deny,
  // Approves while the line is short, turns away when it is long, checks records.
  steady: (x, d) => d.queue.length < 6 ? clean(x) : deny(x),
};
const runs = {};
const run = (style, seed = 1) => (runs[style + seed] = runs[style + seed] || play(seed, STYLES[style], { check: style === 'steady' }));

function sentences(text) { return text.split(/(?<=[.!?])\s+/).filter(Boolean); }
function plain(ep) {
  assert.ok(ep.sentences.length >= 3 && ep.sentences.length <= EP_RULES.maxSentences, `3 to 6 sentences, got ${ep.sentences.length}`);
  assert.equal(sentences(ep.text).length, ep.sentences.length, 'each part is one sentence');
  assert.ok(!/[\u2014\u2013]/.test(ep.text), 'no dashes');
  assert.ok(!/undefined|NaN|null|\[object/.test(ep.text), ep.text);
  assert.equal(ep.label, EP_TONES[ep.tone]);
}

test('different play styles end in different tones', () => {
  const tones = {};
  for (const style of Object.keys(STYLES)) {
    const ep = deskEpilogue(run(style));
    plain(ep);
    tones[style] = ep.tone;
  }
  assert.deepEqual(tones, { greedy: 'compromised', kind: 'merciful', closed: 'cold', steady: 'steady' });
  const texts = Object.keys(STYLES).map(s => deskEpilogue(run(s)).text);
  assert.equal(new Set(texts).size, texts.length, 'four different endings');
});

test('the epilogue is pure: same desk, same words, and the desk is not changed', () => {
  const d = run('steady');
  const before = JSON.stringify(d);
  assert.equal(deskEpilogue(d).text, deskEpilogue(d).text);
  assert.equal(JSON.stringify(d), before);
  assert.equal(deskEpilogue(play(1, STYLES.steady, { check: true })).text, deskEpilogue(d).text, 'a seed replays to the same ending');
});

test('the epilogue speaks to what happened: seats, needs, records, marks', () => {
  const closed = deskEpilogue(run('closed'));
  assert.match(closed.text, /Not one of the \d+ review seats/);
  assert.match(closed.text, /never once checked a record/);
  assert.match(closed.text, /got too few of every one/);
  const greedy = deskEpilogue(run('greedy'));
  assert.match(greedy.text, /marks on your file/);
  assert.equal(greedy.facts.marks, run('greedy').corruption);
  const kind = deskEpilogue(run('kind'));
  assert.ok(kind.facts.stranded >= EP_RULES.mercifulMin);
  assert.match(kind.text, new RegExp(`${kind.facts.stranded} more people with your stamp`));
  const steady = deskEpilogue(run('steady'));
  assert.ok(steady.facts.checks > 0);
  // A need missed is named; all needs met says so.
  for (const ep of [closed, greedy, kind, steady]) {
    if (ep.facts.needsMet === ep.facts.needsTotal) assert.match(ep.text, /every kind of person/);
    else if (ep.facts.needsMet > 0) assert.match(ep.text, /came up short on/);
  }
});

test('an overrun ends in the overrun tone, with the date', () => {
  const d = newDesk({ seed: 4, provider: prov });
  advance(d, prov, 20 * 1440);
  for (const x of pending(d)) decide(d, x.id, x.options[0].id);
  d.exposure = 150;
  advance(d, prov, 60);
  assert.equal(d.endReason, 'overrun');
  const ep = deskEpilogue(d);
  plain(ep);
  assert.equal(ep.tone, 'overrun');
  assert.match(ep.text, /The gate gave way on \d+ \w+ 2097, \d+ days before the Cataclysm/);
});

test('heavy losses on the way up, or aboard, give the hard sky', () => {
  const d = JSON.parse(JSON.stringify(run('steady')));
  const saved = Object.values(d.people).filter(p => p.fate === 'saved');
  for (const p of saved.slice(0, 9)) p.fate = 'lost';
  for (const p of saved.slice(9, 14)) p.fate = 'died';
  const ep = deskEpilogue(d);
  plain(ep);
  assert.equal(ep.tone, 'sky');
  assert.match(ep.text, /You lost 9 of your people on lifts that never docked, and 5 more died aboard/);
});

test('tone rules in order: overrun, compromised, sky, merciful, cold, steady', () => {
  const base = { reason: 'cataclysm', marks: 0, lost: 0, died: 0, saved: 100, stranded: 0, promised: 100, decided: 150 };
  assert.equal(epTone(base), 'steady');
  assert.equal(epTone({ ...base, promised: 40 }), 'cold');
  assert.equal(epTone({ ...base, stranded: 50 }), 'merciful');
  assert.equal(epTone({ ...base, stranded: 50, lost: 12 }), 'sky');
  assert.equal(epTone({ ...base, stranded: 50, lost: 12, marks: 2 }), 'compromised');
  assert.equal(epTone({ ...base, stranded: 50, lost: 12, marks: 2, reason: 'overrun' }), 'overrun');
  assert.equal(epTone({ ...base, marks: 1 }), 'steady', 'one mark alone does not make the run compromised');
});

test('a desk nobody answered is the empty chair, not the steady hand', () => {
  const d = newDesk({ seed: 3, provider: prov });
  while (!d.ended) { if (d.card) answerCard(d, d.card.options[0].id); advance(d, prov, 720); }
  const ep = deskEpilogue(d);
  assert.equal(ep.tone, 'absent');
  assert.equal(ep.label, EP_TONES.absent);
  assert.ok(ep.facts.unanswered >= ep.facts.allCases * 0.9, 'nearly every case expired');
  assert.match(ep.text, /found nobody there/);
  assert.match(ep.text, /were turned away at the gate with no answer/);
  assert.ok(ep.sentences.length >= 3 && ep.sentences.length <= EP_RULES.maxSentences);
  // Answering most cases, either way, is never the empty chair.
  const base = { reason: 'cataclysm', marks: 0, lost: 0, died: 0, saved: 100, stranded: 0, promised: 100, decided: 150, allCases: 130 };
  assert.equal(epTone({ ...base, unanswered: 9 }), 'steady');
  assert.equal(epTone({ ...base, unanswered: 64 }), 'steady');
  assert.equal(epTone({ ...base, unanswered: 65 }), 'absent');
  assert.equal(epTone({ ...base, unanswered: 65, reason: 'overrun' }), 'overrun');
});

test('the facts agree with the end report', () => {
  const d = run('kind'); const R = deskReport(d); const f = epFacts(d);
  assert.equal(f.saved, R.saved.length);
  assert.equal(f.seats, R.seatsFlown);
  assert.equal(f.split, R.split);
  assert.equal(f.needsMet + f.missed.length, R.needs.length);
});

test('history: an entry per finished run, newest first, capped, never twice, never practice', () => {
  const d = run('steady');
  const e = hsEntry(d, deskEpilogue(d), '2026-12-06T10:00:00.000Z');
  assert.deepEqual(Object.keys(e).sort(), ['at', 'label', 'needsMet', 'needsTotal', 'reason', 'saved', 'seats', 'seed', 't', 'tone'].sort());
  assert.equal(e.seed, 1); assert.equal(e.tone, 'steady');
  assert.equal(hsEntry(newDesk({ seed: 2, provider: prov }), deskEpilogue(d), 'x'), null, 'an unfinished run is not recorded');
  const practice = newDesk({ seed: 1, provider: prov, tutorial: true }); practice.ended = true;
  assert.equal(hsEntry(practice, deskEpilogue(d), 'x'), null, 'practice is not recorded');
  let list = hsAdd([], e);
  list = hsAdd(list, e);
  assert.equal(list.length, 1, 'the same run is added once');
  for (let i = 0; i < 30; i++) list = hsAdd(list, { ...e, seed: 100 + i, at: `2026-12-07T00:00:${String(i).padStart(2, '0')}.000Z` });
  assert.equal(list.length, HS_CAP);
  assert.equal(list[0].seed, 129, 'newest first');
  assert.deepEqual(hsParse(JSON.stringify(list)), list, 'round trip');
  assert.deepEqual(hsParse('not json'), []);
  assert.deepEqual(hsParse('{"a":1}'), []);
  assert.deepEqual(hsParse(null), []);
  assert.equal(hsParse(JSON.stringify([e, { seed: 'x' }, null])).length, 1, 'bad entries are dropped');
});

test('sound: cues for lifts that leave with your people, lifts lost and alerts; silent without Web Audio', () => {
  const d = newDesk({ seed: 1, provider: prov });
  let r = sndDiff(null, d);
  assert.deepEqual(r.cues, [], 'a new desk makes no sound by itself');
  for (const x of pending(d)) decide(d, x.id, x.options[0].id);
  const dep = d.departures.find(x => x.status === 'scheduled');
  let snap = r.snap, heard = [];
  for (let i = 0; i < 400 && dep.status === 'scheduled'; i++) { advance(d, prov, 60); if (d.card) answerCard(d, d.card.options[0].id); r = sndDiff(snap, d); snap = r.snap; heard.push(...r.cues); }
  assert.ok(dep.aboard.length > 0 && heard.includes('launch'), 'a lift left with people aboard and rumbled');
  const before = JSON.parse(JSON.stringify(snap));
  dep.status = 'lost';
  d.log.push({ t: d.t, tone: 'alert', text: 'lost' });
  assert.deepEqual(sndDiff(before, d).cues, ['lost'], 'a lost lift calls for the chord (and not a second sound for its log line)');
  const s2 = sndDiff(null, d).snap;
  d.log.push({ t: d.t, tone: 'alert', text: 'Exposure warning' });
  assert.deepEqual(sndDiff(s2, d).cues, ['knell']);
  const s3 = sndDiff(null, d).snap;
  d.log.push({ t: d.t, tone: 'info', text: 'quiet' });
  assert.deepEqual(sndDiff(s3, d).cues, []);
  // In Node there is no Web Audio: every call is a no-op and nothing throws.
  const snd = sndCreate({ muted: false });
  assert.equal(snd.unlock(), false);
  snd.room(true); snd.setMuted(true); snd.setMuted(false);
  assert.equal(snd.play('approve'), false);
  assert.deepEqual(snd.state(), { available: false, ctx: 'none', muted: false, room: false, counts: { approve: 1 } });
});
