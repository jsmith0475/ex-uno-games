// The Noah Protocol, Lift Operations: the campaign that the flights belong to. Pure, no DOM.
//
// EVERYTHING HERE IS A PLACEHOLDER (status 'default'): the lifter, the ship, the dates between lifts, the seat
// numbers and the list are invented for the game and are not Ex Uno canon. Unofficial fan game.
//
// The player is the pilot of Kourou's light lifter. From 2 January 2097 the lifter can fly once every LF_TURN_DAYS;
// the fleet leaves on 10 August 2097. Each lift is flown for real on the flight page (engine/, ?np=...), and what
// happened there comes back as a result:
//   { mission: 'dock'|'rendezvous'|'lift', lift: N, outcome: 'docked'|'lost'|'aborted', used: { ascent, rendezvous, dock }, fuel, flightSeconds }
//
//   lfNew(seed)             -> campaign
//   lfNext(c)               -> the lift on the pad: { n, date, seats, proving, options: [{ id, mission, name, note, steps, locked, why }] } | null when over
//   lfApply(c, result)      -> the log entry it made (people delivered or lost, days used, seats earned); advances the calendar
//   lfSendOnGuidance(c)     -> same, for a lift sent up with nobody at the stick (fewer seats, never credited)
//   lfOver(c) / lfSummary(c)
//   lfManifest(c, n, count) -> who is aboard lift n: [{ name, age, role }] (stable for a campaign)
//   lfDate(day)             -> '2 Jan 2097'
import { rand, seedState } from '../../core/random.js';
import { PEOPLE_GIVEN, PEOPLE_FAMILY, PEOPLE_TRADES } from '../../../../kit/js/people.js';

export const LF_VERSION = 1;
export const LF_KEY = 'exuno-np.campaign.v1';
export const LF_START = Date.UTC(2097, 0, 2);
export const LF_END_DAY = Math.round((Date.UTC(2097, 7, 10) - LF_START) / 86400000);   // the fleet leaves: 10 Aug 2097
export const LF_TURN_DAYS = 21;       // refit and refuel between lifts
export const LF_ABORT_DAYS = 9;       // an aborted lift comes home and goes again sooner
export const LF_LOSS_DAYS = 42;       // a lost lifter has to be replaced
export const LF_BASE_SEATS = 40;      // the cleared load of a new lifter
export const LF_MAX_SEATS = 60;       // the cabin's physical limit
export const LF_STEP_SEATS = 2;       // each step flown by hand raises the cleared load by this
export const LF_GUIDANCE_MARGIN = 10; // seats left empty when nobody is at the stick
export const LF_LIST = 520;           // people on Kourou's list for this lifter
export const LF_SHIP = 'HRT Meridian';
export const LF_LIFTER = 'Lark L-11';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function lfDate(day) { const d = new Date(LF_START + day * 86400000); return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }

export const LF_MISSIONS = Object.freeze([
  { id: 'dock', mission: 'dock', name: 'Final approach', steps: ['dock'], minutes: 3,
    note: 'Guidance flies the launch and the chase. You take the last 120 m and dock.' },
  { id: 'rendezvous', mission: 'rendezvous', name: 'The chase', steps: ['rendezvous', 'dock'], minutes: 8,
    note: 'Guidance flies the launch. You take over in orbit: catch the ship and dock.' },
  { id: 'lift', mission: 'lift', name: 'The whole lift', steps: ['ascent', 'rendezvous', 'dock'], minutes: 15,
    note: 'From the pad to the docking ring, all yours.' },
]);
// one line of weather or trouble for each window (flavour only)
const SITUATIONS = [
  'Clear over the Guiana coast. First flight of a new lifter.', 'Low cloud at the pad, clear above 4 km.', 'Debris warning lifted an hour before the window.',
  'Crowds at the perimeter fence since dawn.', 'Cold front through at midday. Window holds.', 'The fleet reports a berth deck opened early.',
  'Power cuts in Cayenne. The pad runs on its own plant.', 'Ash haze from the north. Visibility 6 km.', 'Two other sites scrubbed today. Kourou is go.',
  'The ship has raised its orbit by a kilometre. Guidance is updated.', 'Last window before the fleet leaves.', 'The fleet is counting hours now.',
];

export function lfNew(seed = 1) {
  return { v: LF_VERSION, seed: seed >>> 0 || 1, day: 0, n: 1, seatsCleared: LF_BASE_SEATS, delivered: 0, lost: 0, flown: 0, byHand: 0,
    docks: { dock: 0, rendezvous: 0, lift: 0 }, log: [], over: false };
}
export function lfOver(c) { return !!c.over || c.day > LF_END_DAY; }

function unlocked(c, id) {
  if (id === 'dock') return { ok: true, why: '' };
  if (id === 'rendezvous') return c.docks.dock + c.docks.rendezvous + c.docks.lift > 0 ? { ok: true, why: '' } : { ok: false, why: 'Dock once first.' };
  return c.docks.rendezvous + c.docks.lift > 0 ? { ok: true, why: '' } : { ok: false, why: 'Fly the chase once first.' };
}

export function lfNext(c) {
  if (lfOver(c)) return null;
  const proving = c.n === 1 && c.flown === 0;
  const seats = proving ? 0 : Math.min(c.seatsCleared, Math.max(0, LF_LIST - c.delivered - c.lost));
  return {
    n: c.n, day: c.day, date: lfDate(c.day), seats, proving, daysLeft: LF_END_DAY - c.day,
    last: c.day + LF_TURN_DAYS > LF_END_DAY, situation: SITUATIONS[(c.n - 1) % SITUATIONS.length],
    options: LF_MISSIONS.map(m => { const u = unlocked(c, m.id); return { ...m, steps: m.steps.slice(), locked: !u.ok, why: u.why }; }),
    guidanceSeats: proving ? 0 : Math.max(0, seats - LF_GUIDANCE_MARGIN),
  };
}

function close(c, entry, days) {
  c.log.push(entry);
  c.flown++;
  c.n++;
  c.day += days;
  if (c.day > LF_END_DAY || LF_LIST - c.delivered - c.lost <= 0) c.over = true;
  return entry;
}

export function lfApply(c, result) {
  const lift = lfNext(c);
  if (!lift || !result) return null;
  const m = LF_MISSIONS.find(x => x.mission === result.mission) || LF_MISSIONS[0];
  const used = result.used || {};
  const entry = { n: lift.n, day: lift.day, mission: m.id, outcome: result.outcome, seats: lift.seats, delivered: 0, lost: 0, hand: [], earned: 0,
    fuel: +result.fuel || 0, seconds: +result.flightSeconds || 0, proving: lift.proving };
  if (result.outcome === 'docked') {
    entry.delivered = lift.seats; c.delivered += lift.seats; c.docks[m.id]++;
    entry.hand = m.steps.filter(s => !used[s]);
    c.byHand += entry.hand.length;
    const before = c.seatsCleared;
    c.seatsCleared = Math.min(LF_MAX_SEATS, c.seatsCleared + entry.hand.length * LF_STEP_SEATS);
    entry.earned = c.seatsCleared - before;
    return close(c, entry, LF_TURN_DAYS);
  }
  if (result.outcome === 'lost') {
    entry.lost = lift.seats; c.lost += lift.seats; c.seatsCleared = LF_BASE_SEATS;
    return close(c, entry, LF_LOSS_DAYS);
  }
  entry.outcome = 'aborted';
  return close(c, entry, LF_ABORT_DAYS);
}

export function lfSendOnGuidance(c) {
  const lift = lfNext(c);
  if (!lift) return null;
  const n = lift.guidanceSeats;
  c.delivered += n;
  return close(c, { n: lift.n, day: lift.day, mission: 'guidance', outcome: 'docked', seats: n, delivered: n, lost: 0, hand: [], earned: 0, fuel: 0, seconds: 0, proving: lift.proving }, LF_TURN_DAYS);
}

export function lfSummary(c) {
  const left = Math.max(0, LF_LIST - c.delivered - c.lost);
  const share = c.delivered / LF_LIST;
  let tone, title, text;
  if (c.lost >= 60) { tone = 'grave'; title = 'The price of the sky'; text = 'People who trusted the lifter did not arrive. The ones who did will carry that with them.'; }
  else if (share >= 0.85) { tone = 'bright'; title = 'An empty list'; text = 'Almost nobody was left standing at Kourou when the fleet lit its engines.'; }
  else if (share >= 0.6) { tone = 'steady'; title = 'A full ship'; text = 'Most of the list is aboard. The rest watched the last lift go from the fence.'; }
  else if (c.flown === 0) { tone = 'absent'; title = 'The pad stayed cold'; text = 'No lift flew. The fleet left without anyone from this list.'; }
  else { tone = 'thin'; title = 'Too few windows'; text = 'The lifter flew, but the calendar ran out with most of the list still on the ground.'; }
  return { delivered: c.delivered, lost: c.lost, left, list: LF_LIST, flown: c.flown, byHand: c.byHand, seatsCleared: c.seatsCleared, share, tone, title, text };
}

export function lfManifest(c, n, count) {
  let state = seedState(((c.seed * 7919) ^ (n * 104729)) >>> 0);
  const next = () => { const [v, s] = rand(state); state = s; return v; };
  const pick = list => list[Math.floor(next() * list.length)];
  const out = [];
  for (let i = 0; i < count; i++) {
    const age = next() < 0.22 ? 2 + Math.floor(next() * 14) : 18 + Math.floor(next() * 50);
    out.push({ name: pick(PEOPLE_GIVEN) + ' ' + pick(PEOPLE_FAMILY), age, role: age < 16 ? 'child' : pick(PEOPLE_TRADES) });
  }
  return out;
}

export function lfSave(c) { return JSON.stringify(c); }
export function lfLoad(json) {
  try {
    const c = JSON.parse(json);
    if (!c || c.v !== LF_VERSION || !Array.isArray(c.log) || typeof c.day !== 'number' || !c.docks) return null;
    return c;
  } catch { return null; }
}
