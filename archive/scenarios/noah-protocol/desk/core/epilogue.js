// The Noah Protocol, dossier desk: the epilogue at the end of a run. Pure, no DOM, no random source: the same desk
// always gives the same words. It reads what the player did (deskReport plus a few fields on the desk) and picks
// one tone, then puts together three to six short sentences from the facts that matter most for that tone.
//
//   deskEpilogue(desk) -> { tone, label, sentences: [string], text, facts }
//
// Tones, in the order they are tried (the first that fits wins):
//   overrun      the town broke in before the Cataclysm
//   absent       most of the cases that reached the desk were never answered at all
//   compromised  two or more marks on the officer's file (favours, gold, a sister)
//   sky          the sky took a heavy share: many of your people lost on lifts or dead aboard
//   merciful     far more people approved than seats came for them
//   cold         most people who reached the desk were turned away
//   steady       none of the above: the line kept close to the seats
// Thresholds are demo tuning numbers in EP_RULES. The words are invented for this demo and are not Ex Uno canon.
import { GAME_END, MIN_PER_DAY, fmtDate } from '../../core/time.js';
import { deskReport } from './desk.js';

export const EP_RULES = Object.freeze({
  compromisedMarks: 2,      // corruption marks on file for the compromised tone
  skyMin: 6,                // people lost or dead aboard, at least this many ...
  skyShare: 0.1,            // ... and at least this share of those saved
  mercifulMin: 12,          // people approved who never got a seat, at least this many ...
  mercifulShare: 0.4,       // ... and at least this share of those saved
  coldShare: 0.4,           // under this share of decided people approved
  absentShare: 0.5,         // at least this share of the cases expired unanswered (and at least absentMin of them)
  absentMin: 10,
  maxSentences: 6,
});

export const EP_TONES = Object.freeze({
  overrun: 'The overrun',
  absent: 'The empty chair',
  compromised: 'The compromised',
  sky: 'The hard sky',
  merciful: 'The merciful one',
  cold: 'The cold arithmetician',
  steady: 'The steady hand',
});

const epPlural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function epList(words) {
  if (words.length <= 1) return words.join('');
  return words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1];
}
const EP_NEED_WORDS = { medicine: 'medics', engineering: 'engineers', food: 'growers', knowledge: 'teachers', children: 'children' };

/** The facts the epilogue (and the run history) are built from. */
export function epFacts(d) {
  const R = deskReport(d);
  const saved = R.saved.length, lost = R.lost.length, died = R.died.length, stranded = R.stranded.length;
  const promised = saved + lost + died + stranded + R.refused.length + R.taken.length;
  const turned = R.denied.length + R.expired.length;
  const decided = promised + R.denied.length;
  const favours = d.dossiers.filter(x => x.choice && x.status !== 'pending' && ((x.options.find(o => o.id === x.choice) || {}).fx || {}).favour > 0).length;
  const met = R.needs.filter(n => n.have >= n.want);
  return {
    reason: R.reason, date: R.date, daysLeft: Math.max(0, Math.ceil((GAME_END - R.date) / MIN_PER_DAY)),
    saved, seats: R.seatsFlown, lost, died, stranded, promised, turned, decided,
    unanswered: d.dossiers.filter(x => x.status === 'expired' && !x.noSeat).length, allCases: d.dossiers.filter(x => !x.noSeat).length,
    emptySeats: Math.max(0, R.seatsFlown - saved - lost - died),
    needsMet: met.length, needsTotal: R.needs.length, missed: R.needs.filter(n => n.have < n.want).map(n => n.id),
    split: R.split, marks: d.corruption || 0, favours,
    checks: d.dossiers.filter(x => x.checked).length, cases: R.decided,
    forged: R.saved.filter(p => p.fraud).length,
    cameBack: R.cameBack.length, flown: R.flown, flownDocked: R.flownDocked,
  };
}

/** Which tone the run earned. */
export function epTone(f) {
  if (f.reason === 'overrun') return 'overrun';
  if (f.unanswered >= Math.max(EP_RULES.absentMin, (f.allCases || 0) * EP_RULES.absentShare)) return 'absent';
  if (f.marks >= EP_RULES.compromisedMarks) return 'compromised';
  if (f.lost + f.died >= Math.max(EP_RULES.skyMin, f.saved * EP_RULES.skyShare)) return 'sky';
  if (f.stranded >= Math.max(EP_RULES.mercifulMin, f.saved * EP_RULES.mercifulShare)) return 'merciful';
  if (f.decided > 0 && f.promised / f.decided < EP_RULES.coldShare) return 'cold';
  return 'steady';
}

// One sentence (or null) per kind of fact. Each knows the tone, so the same fact can be said in the tone's voice.
const EP_FACT = {
  seats(f, tone) {
    if (!f.seats && !f.saved) return 'No lift carried a review seat before the end.';
    if (!f.saved) return `Not one of the ${f.seats} review seats that flew carried a person you approved.`;
    if (f.saved >= f.seats) return 'Your people filled every review seat that flew.';
    if (tone === 'cold' && f.emptySeats > 2) return `Of the ${f.seats} review seats that flew, ${f.emptySeats} went up empty.`;
    if (f.emptySeats <= Math.max(1, f.seats * 0.05)) return 'Almost every review seat that flew carried someone you approved.';
    return `Of the ${f.seats} review seats that flew, ${f.saved} carried someone you approved.`;
  },
  stranded(f, tone) {
    if (!f.stranded) return null;
    if (tone === 'merciful') return `When it ended, ${f.stranded} more people with your stamp on their papers were still waiting at the gate.`;
    if (tone === 'overrun') return f.stranded === 1 ? 'One person you approved was still in the line when the gate fell.' : `When the gate fell, ${f.stranded} people you approved were still in the line.`;
    return f.stranded === 1 ? 'One person you approved never got a seat.' : `In the end, ${f.stranded} people you approved never got a seat.`;
  },
  needs(f) {
    if (f.needsMet === f.needsTotal) return 'The fleet got every kind of person it asked this desk to find.';
    if (f.needsMet === 0) return 'The fleet asked for doctors, engineers, growers, teachers and children, and got too few of every one.';
    return `The fleet came up short on ${epList(f.missed.map(id => EP_NEED_WORDS[id] || id))}.`;
  },
  split(f, tone) {
    if (!f.split) return null;
    if (tone === 'cold') return `You split ${epPlural(f.split, 'household', 'households')} to make the numbers work.`;
    return `You split ${epPlural(f.split, 'household', 'households')}, and some of them will not forgive it.`;
  },
  losses(f) {
    if (!f.lost && !f.died) return null;
    if (!f.lost) return `${f.died === 1 ? 'One of your people' : `Of your people, ${f.died}`} died aboard after they arrived.`;
    return `You lost ${f.lost} of your people on lifts that never docked` + (f.died ? `, and ${f.died} more died aboard after they arrived.` : '.');
  },
  marks(f, tone) {
    if (!f.marks && !f.favours) return null;
    if (tone === 'compromised') return `There are ${f.marks} marks on your file at the ORC, and ${f.favours ? epPlural(f.favours, 'favour', 'favours') + ' bought seats you did not earn' : 'every one of them is true'}.`;
    if (f.marks) return f.marks === 1 ? 'One mark sits on your file at the ORC.' : `${f.marks} marks sit on your file at the ORC.`;
    return null;
  },
  checks(f, tone) {
    if (!f.cases) return null;
    if (!f.checks) return f.forged ? `You never checked a record, and ${epPlural(f.forged, 'forged form', 'forged forms')} reached the fleet.` : 'You never once checked a record.';
    if (f.checks >= f.cases * 0.5) return tone === 'cold' ? 'You checked most records before you signed, and trusted none of them.' : 'You checked most records before you signed.';
    if (f.forged) return f.forged === 1 ? 'Unchecked, one forged form got past you.' : `Unchecked, ${f.forged} forged forms got past you.`;
    return null;
  },
  unanswered(f) {
    if (!f.unanswered) return null;
    return `Of the ${f.allCases} cases that came, ${f.unanswered} waited their five days and were turned away at the gate with no answer.`;
  },
  cameBack(f) {
    if (!f.cameBack) return null;
    return f.cameBack === 1 ? 'One of your choices came back to you before the end.' : `Before the end, ${f.cameBack} of your choices came back to you.`;
  },
  flown(f) {
    if (!f.flown) return null;
    if (f.flownDocked === f.flown) return f.flown === 1 ? 'You brought one lift in by hand, and it docked.' : `You brought ${f.flown} lifts in by hand, and every one docked.`;
    return f.flownDocked ? `You flew ${f.flown} approaches yourself and missed ${f.flown - f.flownDocked}.` : (f.flown === 1 ? 'You flew one approach yourself, and missed.' : `You flew ${f.flown} approaches yourself, and missed them all.`);
  },
};

// The facts each tone reaches for first. Anything that has nothing to say is passed over.
const EP_ORDER = {
  overrun: ['seats', 'stranded', 'losses', 'needs', 'marks'],
  absent: ['unanswered', 'seats', 'needs', 'stranded'],
  compromised: ['marks', 'seats', 'needs', 'checks', 'losses'],
  sky: ['losses', 'seats', 'needs', 'flown', 'checks'],
  merciful: ['seats', 'stranded', 'split', 'needs', 'losses'],
  cold: ['seats', 'needs', 'split', 'checks', 'cameBack'],
  steady: ['seats', 'needs', 'checks', 'cameBack', 'flown', 'split'],
};

function epOpen(f, tone) {
  switch (tone) {
    case 'overrun': return `The gate gave way on ${fmtDate(f.date)}, ${epPlural(f.daysLeft, 'day', 'days')} before the Cataclysm, and the desk closed with cases still on it.`;
    case 'absent': return 'The cases came to your desk, and most of them found nobody there.';
    case 'compromised': return 'Some seats went to people who could pay for them, and the record says so.';
    case 'sky': return 'You did the work at the desk, and the sky took its share of it anyway.';
    case 'merciful': return 'You said yes more often than the sky could carry.';
    case 'cold': return f.saved ? 'You treated every seat as a sum to be solved.' : 'You kept the door shut.';
    default: return 'You kept the line close to the seats the sky could carry.';
  }
}
function epClose(f, tone) {
  switch (tone) {
    case 'overrun': return f.saved ? 'The ones you got out are aboard, and everyone else is still in Kourou.' : 'Nobody you approved got out.';
    case 'absent': return 'Not deciding was a decision too, and the gate made it for you.';
    case 'compromised': return 'The people you sold seats to are alive, and so are the questions.';
    case 'sky': return 'The losses were not your choice, but the names are still yours.';
    case 'merciful': return 'Every yes was kind when you said it.';
    case 'cold': return f.saved ? 'The numbers add up, and nobody will thank you for it.' : 'The ships left full of other people\'s choices.';
    default: return f.needsMet === f.needsTotal ? 'It was not enough, and nothing could have been, but it was close to the best the sky allowed.' : 'It was not enough, and nothing could have been.';
  }
}

/** The epilogue for a finished (or any) desk. */
export function deskEpilogue(d) {
  const f = epFacts(d);
  const tone = epTone(f);
  const middle = [];
  for (const key of EP_ORDER[tone]) {
    if (middle.length >= EP_RULES.maxSentences - 2) break;
    const s = EP_FACT[key](f, tone);
    if (s) middle.push(s);
  }
  const sentences = [epOpen(f, tone), ...middle, epClose(f, tone)];
  return { tone, label: EP_TONES[tone], sentences, text: sentences.join(' '), facts: f };
}
