// The Noah Protocol, dossier desk: the game. Pure data and functions, no DOM. A desk is a plain object that
// JSON.stringify saves and loadDesk restores; the rendezvous provider is passed in, never stored.
//
// The player is the review officer at Lift Site 01, Kourou, from 2 January 2097 to the Second Great Cataclysm on
// 10 August 2097. Cases the lists cannot settle cross the desk; every approve or deny is final. Approved people
// wait in line for a lift. HOW MANY SEATS A LIFT HAS FOR THE DESK IS NOT SCRIPTED: each lift flies in a real
// window to a fleet ship (scenarios/noah-protocol/core/rendezvous.js), and the review seats are the delta-v the
// window leaves spare, one seat per DESK_RULES.dvPerSeat m/s (see seatsFor). Ships leave on their last safe day,
// so as August nears there are fewer, poorer windows. Debris, storms and the Apex War wreck plans on the way.
//
//   newDesk({ seed, provider })            -> desk
//   advance(desk, provider, minutes)       -> { stopped: null | 'card' | 'end' }
//   decide(desk, dossierId, optionId)      -> dossier  (final)
//   checkRecord(desk, provider, dossierId) -> text     costs DESK_RULES.checkMin of the clock
//   answerCard(desk, optionId)
//   pending(desk) / nextDeparture(desk) / deskReport(desk) / loadDesk(json)
//   resolveApproach(desk, depId, result)  the optional flying moment: what the hand-flown approach did (see FL_DESK)
//   newDesk({ seed, provider, tutorial: true }) -> a guided desk: no cases or events arrive by themselves and
//   nothing expires; the page adds fixed cases with addCase(desk, force) and the Navy card with raiseCard(desk).
//
// Choices come back. A decision (or a hidden problem nobody checked) can schedule a dated follow-up on
// d.followups (plain JSON, see DESK_FOLLOWUPS): a case that returns to the desk, a card that stops the clock, or a
// log line with effects. What they did is kept on d.record for the end report. The practice desk schedules none.
import { GAME_END, MIN_PER_DAY, fmtDate, fmtDateTime, isoToMin } from '../../core/time.js';
import { seedState, draw, int, rand } from '../../core/random.js';
import { CRAFT_CLASSES, START_SHIPS, unloadMin } from '../../core/vessels.js';
import { LIFT_SITES, FLEET_ORBITS } from '../../../../world/places.js';
import { makeDossier, checkDossier, DESK_TAGS } from './dossiers.js';
import { FL_RULES } from './flight.js';

export const DESK_VERSION = 1;
export const DESK_START = isoToMin('2097-01-02T06:00:00Z');
// Demo defaults, every one of them a tuning number and not canon.
export const DESK_RULES = Object.freeze({
  site: 'lift-01',
  dvPerSeat: 110,         // m/s of spare delta-v per review seat (stated rule: more margin, more payload)
  maxSeats: 6,            // review seats a lift can give the desk, before favours
  arriveMin: 1.0 * MIN_PER_DAY, arriveSpread: 1.3 * MIN_PER_DAY,  // a new case every 1.0 to 2.3 days
  expireMin: 5 * MIN_PER_DAY,   // an unanswered case is turned away after this
  maxPending: 6,          // cases on the desk at once; more wait in the post room
  checkMin: 6 * 60,       // a record check takes this much of the clock
  lookAhead: 3 * MIN_PER_DAY,
  bestWithinMin: 12 * 60, // the scheduler waits up to this long after the first window for one with more seats
  exposureDecayPerDay: 0.5, exposureWarn: 70, exposureOverrun: 100,
  noEscortFactor: 8,      // a lift without escort is lost this many times as often
  replacementDays: 6,     // a lost lifter is replaced after this
  larkJoins: isoToMin('2097-07-01T00:00:00Z'),
  lieChance: 0.18,        // share of skilled routine forms with a bought qualification, before the forger case
});
// What the fleet asked this desk to find. Demo defaults, sized for about 150 review seats over about 50 lifts in a run.
export const DESK_NEEDS = Object.freeze({ medicine: 10, engineering: 14, food: 10, knowledge: 8, children: 25 });

const STEP = 30;

export function newDesk({ seed = 1, provider, tutorial = false }) {
  const site = LIFT_SITES.find(s => s.id === DESK_RULES.site);
  const d = {
    version: DESK_VERSION, seed, rng: seedState('desk:' + seed), t: DESK_START, ended: false, endReason: null,
    site: { id: site.id, place: site.place, name: site.name, lat: site.lat, lon: site.lon, closedUntil: 0 },
    ships: START_SHIPS.map(s => {
      const o = FLEET_ORBITS.find(x => x.id === s.orbit);
      return { id: s.id, name: s.name, orbitName: o.name, lastSafe: isoToMin(s.lastSafe), gone: false,
        orbit: { incDeg: o.incDeg, raanDeg: o.raanDeg, altKm: o.altKm, argLatDeg: s.argLatDeg, epochMin: 0 } };
    }),
    craft: [{ id: 'B-02', cls: 'bulwark', status: 'ready', readyAt: DESK_START, retryAt: 0, flights: 0 }],
    departures: [], nextDep: 1,
    dossiers: [], nextDossier: 1, nextPerson: 1, nextDossierAt: DESK_START + 30, arcsUsed: {}, lastArc: null, usedNames: {},
    people: {}, queue: [],
    exposure: 10, warned: false, navy: 0, favour: 0, reqPending: 0, noEscortNext: false, corruption: 0,
    lieChance: DESK_RULES.lieChance, nextCraft: 3,
    card: null, script: [], log: [],
    followups: [], nextFollow: 1, record: [],
  };
  d.script = makeDeskScript(d);
  deskLog(d, 'info', `Review desk open at ${d.site.place}. The Second Great Cataclysm is due on ${fmtDate(GAME_END)}.`);
  if (tutorial) {
    d.tutorial = true; d.nextDossierAt = GAME_END + 1;
    // The first lift waits a day, so the practice cases (and a record check) are done before it leaves.
    d.craft[0].readyAt = d.t + MIN_PER_DAY;
    d.script = d.script.filter(e => e.kind === 'bulletin').slice(0, 1);
  } else { arriveDossier(d); arriveDossier(d); }
  planDepartures(d, provider);
  return d;
}

export function loadDesk(json) {
  const d = typeof json === 'string' ? JSON.parse(json) : json;
  if (!d || d.version !== DESK_VERSION) throw new Error('saved desk is from another version');
  // A person is one object shared by its dossier and desk.people; JSON makes two copies, so join them again.
  for (const dos of d.dossiers) dos.people = dos.people.map(p => d.people[p.id] || p);
  // Saves from before follow-ups existed.
  if (!d.followups) { d.followups = []; d.nextFollow = 1; d.record = []; }
  return d;
}

function deskLog(d, tone, text) { d.log.push({ t: d.t, tone, text }); if (d.log.length > 300) d.log.splice(0, d.log.length - 300); }
const deskShip = (d, id) => d.ships.find(s => s.id === id);
const deskCraft = (d, id) => d.craft.find(c => c.id === id);
export const pending = d => d.dossiers.filter(x => x.status === 'pending');
export function nextDeparture(d) {
  return d.departures.filter(x => x.status === 'scheduled').sort((a, b) => a.launch - b.launch)[0] || null;
}
export function seatsOf(dep) { return Math.max(0, dep.seats + dep.bonus + (dep.flSeat || 0) - dep.req); }
export function queuedPeople(d) { return d.queue.map(id => d.people[id]); }

/** Review seats a window gives: one per dvPerSeat m/s of spare delta-v, at most maxSeats. */
export function seatsFor(cls, dvTotal) {
  return Math.max(0, Math.min(DESK_RULES.maxSeats, Math.floor((cls.dvMax - dvTotal) / DESK_RULES.dvPerSeat)));
}

// ---------------------------------------------------------------- the dated script (seeded)
const DESK_BULLETINS = [
  ['2097-01-02T07:00:00Z', 'Tracking note: the Interloper is past Saturn\'s distance and still leaving. Its pass in 2090 left Earth\'s year about 30 days longer and its sunlight about a tenth weaker. The Freeze is what that did.'],
  ['2097-01-20T00:00:00Z', 'Freeze bulletin: rail lines north of the 40th parallel closed for the season. More people are walking to the coast.'],
  ['2097-02-14T00:00:00Z', 'Freeze bulletin: harvest estimates cut again. Bread ration lowered in four regions.'],
  ['2097-03-10T00:00:00Z', 'Apex War: the fighting moves into Earth-Moon space. Navy escorts are spread thin.'],
  ['2097-04-05T00:00:00Z', 'Freeze bulletin: sea ice reaches the Bay of Biscay in April for the first time on record.'],
  ['2097-05-01T00:00:00Z', 'ORC circular: the fleet reports berths filling faster than planned. Review seats will tighten after July.'],
  ['2097-06-01T00:00:00Z', 'Freeze bulletin: the Kourou shelter holds three times its rated number. The gate queue is two kilometres long.'],
  ['2097-07-10T00:00:00Z', 'ORC circular: the last fleet ships leave between 20 July and 8 August. No lift will be flown that cannot dock before its ship leaves.'],
  ['2097-08-01T00:00:00Z', 'Tracking note: the Second Great Cataclysm is now certain to the hour. Ten days remain.'],
];

function makeDeskScript(d) {
  const ev = DESK_BULLETINS.map(([iso, text]) => ({ t: isoToMin(iso), kind: 'bulletin', text }));
  for (let day = 12; day < 214; day += int(d, 18, 34)) ev.push({ t: DESK_START + (day + draw(d)) * MIN_PER_DAY, kind: 'debris', delay: int(d, 6, 20) * 60 });
  for (let day = 20; day < 214; day += int(d, 26, 40)) ev.push({ t: DESK_START + (day + draw(d)) * MIN_PER_DAY, kind: 'storm', days: int(d, 1, 3) });
  for (const day of [55, 118, 176]) ev.push({ t: DESK_START + (day + int(d, -6, 6) + draw(d)) * MIN_PER_DAY, kind: 'requisition' });
  ev.push({ t: DESK_RULES.larkJoins, kind: 'lark' });
  return ev.sort((a, b) => a.t - b.t);
}

// ---------------------------------------------------------------- departures from real windows
function planDepartures(d, provider) {
  for (const c of d.craft) {
    if (c.status !== 'ready' || d.t < c.retryAt) continue;
    if (d.departures.some(x => x.craftId === c.id && x.status === 'scheduled')) continue;
    const cls = CRAFT_CLASSES[c.cls];
    const from = Math.max(d.t + 60, c.readyAt, d.site.closedUntil);
    const cands = [];
    for (const ship of d.ships) {
      if (ship.gone) continue;
      for (const w of provider.windows({ site: d.site, orbit: ship.orbit, from, to: from + DESK_RULES.lookAhead })) {
        if (w.dv.total > cls.dvMax || w.arrive > ship.lastSafe || w.arrive > GAME_END || w.open < d.site.closedUntil) continue;
        const seats = seatsFor(cls, w.dv.total);
        if (seats < 1) continue;
        cands.push({ w, ship, seats });
      }
    }
    // The first window, unless a better one (more seats) opens within bestWithinMin of it.
    cands.sort((a, b) => a.w.launch - b.w.launch);
    let best = null;
    for (const x of cands) {
      if (cands[0].w.launch + DESK_RULES.bestWithinMin < x.w.launch) break;
      if (!best || x.seats > best.seats) best = x;
    }
    if (!best) {
      c.retryAt = d.t + MIN_PER_DAY;
      if (!d.ships.some(s => !s.gone && s.lastSafe > d.t + MIN_PER_DAY)) continue;
      deskLog(d, 'warn', `${c.id}: no window in the next three days leaves any review seats. Trying again tomorrow.`);
      continue;
    }
    const bonus = Math.min(2, d.favour); d.favour -= bonus;
    const req = d.reqPending; d.reqPending = 0;
    const flSeat = c.flSeat || 0; delete c.flSeat;
    const dep = {
      id: 'LFT-' + String(d.nextDep++).padStart(3, '0'), craftId: c.id, cls: c.cls, shipId: best.ship.id,
      launch: best.w.launch, arrive: best.w.arrive, dv: best.w.dv.total, dvMax: cls.dvMax, pass: best.w.pass,
      seats: best.seats, bonus, req, escort: !d.noEscortNext, aboard: [], status: 'scheduled', provider: best.w.provider,
      lost: false,
    };
    if (flSeat) dep.flSeat = flSeat;
    d.noEscortNext = false;
    d.departures.push(dep);
  }
}

function scrub(d, dep, why, delay) {
  dep.status = 'scrubbed'; dep.note = why;
  const c = deskCraft(d, dep.craftId); if (c) c.retryAt = d.t + (delay || 0);
  if (c && dep.flSeat) c.flSeat = (c.flSeat || 0) + dep.flSeat;
  d.favour += dep.bonus; d.reqPending += dep.req;
  if (!dep.escort) d.noEscortNext = true;
  deskLog(d, 'warn', `${dep.id} to ${deskShip(d, dep.shipId).name} scrubbed: ${why}.`);
}

function launch(d, dep) {
  const ship = deskShip(d, dep.shipId), cls = CRAFT_CLASSES[dep.cls];
  let free = seatsOf(dep);
  const boarded = [], refused = [];
  while (free > 0 && d.queue.length) {
    const p = d.people[d.queue.shift()];
    if (p.refuse && draw(d) < p.refuse) { p.fate = 'refused'; refused.push(p); continue; }
    p.fate = 'flying'; p.dep = dep.id; p.ship = ship.id; boarded.push(p.id); free--;
  }
  dep.aboard = boarded; dep.status = 'flying';
  const c = deskCraft(d, dep.craftId); c.status = 'flying'; c.flights++;
  const risk = cls.lossPerFlight * (dep.escort ? 1 : DESK_RULES.noEscortFactor);
  dep.lost = draw(d) < risk;
  flConsider(d, dep, c);
  const names = boarded.map(id => fullName(d.people[id]));
  deskLog(d, 'ok', `${dep.id} lifted for ${ship.name} with ${boarded.length ? boarded.length + ' of your people' : 'none of your people aboard'}` + (names.length ? `: ${names.join(', ')}.` : '.') + (dep.escort ? '' : ' No escort.'));
  for (const p of refused) deskLog(d, 'warn', `${fullName(p)} would not board alone. The seat went to the next in line.`);
}

function dock(d, dep, provider) {
  const ship = deskShip(d, dep.shipId), c = deskCraft(d, dep.craftId), cls = CRAFT_CLASSES[dep.cls];
  if (dep.lost) {
    dep.status = 'lost';
    for (const id of dep.aboard) if (d.people[id].fate === 'flying') d.people[id].fate = 'lost';
    c.status = 'lost';
    deskLog(d, 'alert', dep.flLost
      ? `${dep.id} was lost on its second approach to ${ship.name}. ${deskAboard(dep.aboard.length)}`
      : `${dep.id} was lost on the way to ${ship.name}. ${deskAboard(dep.aboard.length)}`);
    const id = (dep.cls === 'lark' ? 'L-' : 'B-') + String(10 + d.nextCraft++).padStart(2, '0');
    d.craft.push({ id, cls: dep.cls, status: 'turnround', readyAt: d.t + DESK_RULES.replacementDays * MIN_PER_DAY, retryAt: 0, flights: 0 });
    deskLog(d, 'info', `${id} is assigned to ${d.site.place} as a replacement, ready in ${DESK_RULES.replacementDays} days.`);
    return;
  }
  dep.status = 'docked';
  for (const id of dep.aboard) if (d.people[id].fate === 'flying') d.people[id].fate = 'saved';
  const sick = dep.aboard.map(id => d.people[id]).filter(p => p.contagious);
  if (sick.length) {
    const others = Object.values(d.people).filter(p => p.fate === 'saved' && p.ship === ship.id && !p.contagious);
    const n = Math.min(others.length, int(d, 1, 3));
    for (let i = 0; i < n; i++) { const p = others.splice(int(d, 0, others.length - 1), 1)[0]; p.fate = 'died'; p.diedOf = 'tuberculosis'; }
    deskLog(d, 'alert', `Tuberculosis aboard ${ship.name}, traced to ${fullName(sick[0])}. ` + (n ? `${n === 1 ? 'One' : n} of your people died of it in the weeks after.` : 'Nobody else from your desk caught it.'));
  }
  const back = provider.landing({ site: d.site, orbit: ship.orbit, from: d.t + unloadMin(cls.pax) });
  c.status = 'turnround'; c.readyAt = Math.max(d.t, back.touchdown) + cls.turnroundMin; c.retryAt = 0;
}

// ---------------------------------------------------------------- dossiers
function arriveDossier(d, force) {
  const dos = makeDossier(d, d.nextDossier++, force);
  dos.arrive = d.t; dos.expires = d.tutorial ? GAME_END : d.t + DESK_RULES.expireMin;
  if (dos.about) {
    const prev = d.dossiers.find(x => x.id === dos.about);
    const on = prev ? fmtDate(prev.decidedAt).replace(/^0/, '') : 'an earlier day';
    dos.text = dos.text.replace('{deniedOn}', on).replace('{decidedOn}', on);
    if (prev) dos.aboutRef = prev.ref;
  }
  // A person who comes back (a follow-up case) is the same person, with a new chance and a clean slate.
  for (const p of dos.people) { p.fate = 'pending'; p.dossier = dos.id; delete p.refuse; d.people[p.id] = p; }
  d.dossiers.push(dos);
  return dos;
}

/** Tutorial: put a fixed case on the desk now. force = { arc, hidden, role, alone } (see dossiers.js). */
export function addCase(d, force) { return arriveDossier(d, force); }
/** Tutorial: the Navy requisition card, now. */
export function raiseCard(d) { d.card = DESK_CARDS.requisition(2 + d.navy); }

export function decide(d, dosId, optionId) {
  const dos = d.dossiers.find(x => x.id === dosId);
  if (!dos || dos.status !== 'pending') throw new Error('that case is closed');
  const opt = dos.options.find(o => o.id === optionId);
  if (!opt) throw new Error('no such choice');
  dos.choice = opt.id; dos.decidedAt = d.t;
  dos.status = dos.noSeat ? 'filed' : opt.take.length ? 'approved' : 'denied';
  const fx = { ...(opt.fx || {}) };
  if (dos.hidden && dos.hidden.kind === 'filed' && fx.exposure < 0) fx.exposure = 20;
  dos.people.forEach((p, i) => {
    if (opt.take.includes(i)) {
      p.fate = 'approved'; d.queue.push(p.id);
      if (opt.refuse && dos.people.length > opt.take.length) p.refuse = opt.refuse;
      if (dos.hidden && !dos.checked && i === 0) {
        if (dos.hidden.kind === 'fraud') p.fraud = true;
        if (dos.hidden.kind === 'contagion') p.contagious = true;
        if (dos.hidden.kind === 'violent' || dos.hidden.kind === 'note') p.secret = dos.hidden.find;
      }
    } else p.fate = 'denied';
  });
  if (fx.exposure) d.exposure = Math.max(0, d.exposure + fx.exposure);
  if (fx.favour) d.favour += fx.favour;
  if (fx.navy) d.navy = Math.max(0, d.navy + fx.navy);
  if (fx.lieChance) d.lieChance = Math.max(0.02, d.lieChance + fx.lieChance);
  if (fx.corruption) d.corruption += fx.corruption;
  if (fx.gamble && draw(d) < 0.5) { d.exposure += fx.gamble; deskLog(d, 'alert', 'The march came to the gate. Cameras were there.'); }
  if (fx.close) closeSite(d, fx.close * MIN_PER_DAY, 'gate closed against the march');
  deskScheduleFollowups(d, dos, opt);
  return dos;
}

export function checkRecord(d, provider, dosId) {
  const dos = d.dossiers.find(x => x.id === dosId);
  if (!dos || dos.status !== 'pending') throw new Error('that case is closed');
  const text = checkDossier(d, dos);
  advance(d, provider, DESK_RULES.checkMin);
  return text;
}

function closeSite(d, minutes, why) {
  d.site.closedUntil = Math.max(d.site.closedUntil, d.t + minutes);
  for (const dep of d.departures) if (dep.status === 'scheduled' && dep.launch - 5 < d.site.closedUntil) scrub(d, dep, why, 0);
  deskLog(d, 'warn', `${d.site.place} closed until ${fmtDateTime(d.site.closedUntil)}: ${why}.`);
}

// ---------------------------------------------------------------- cards
const DESK_CARDS = {
  requisition: n => ({
    kind: 'requisition', n, title: 'Apex War // Navy requisition',
    text: `The Royal Space Navy wants ${n} seats on your next lift for officers rotating to the fleet. Refuse, and the Navy will not escort that lift.`,
    options: [
      { id: 'give', label: `Give ${n} seats`, note: `${n} fewer review seats on the next lift.` },
      { id: 'refuse', label: 'Refuse', note: `The next lift flies without escort: ${DESK_RULES.noEscortFactor} times the usual risk of loss. The Navy remembers: its next requisition will be larger.` },
    ],
  }),
};

export function answerCard(d, optionId) {
  const c = d.card; if (!c) return;
  if (c.kind === 'requisition') {
    if (optionId === 'give') {
      const dep = nextDeparture(d);
      if (dep) dep.req += c.n; else d.reqPending += c.n;
      deskLog(d, 'info', `${c.n} seats on the next lift given to the Navy.`);
    } else {
      const dep = nextDeparture(d);
      if (dep) dep.escort = false; else d.noEscortNext = true;
      d.navy += 1;
      deskLog(d, 'warn', 'Requisition refused. The next lift flies without escort.');
    }
  } else if (c.kind === 'approach') {
    // 'fly': the page opens the approach and calls resolveApproach with what happened; the card (and the clock)
    // stay held until then, so a reload offers the card again. Anything else is guidance: the existing outcome.
    if (optionId === 'fly') { c.flying = true; return; }
    resolveApproach(d, c.depId, { outcome: 'guidance' });
    return;
  } else if (c.kind === 'followup') {
    const f = d.followups.find(x => x.id === c.fid);
    d.card = null;
    if (f) { f.answer = optionId; DESK_FOLLOWUPS[c.key].answer(d, f, optionId); }
  }
  d.card = null;
}

// ---------------------------------------------------------------- follow-ups: choices that come back
// A follow-up is plain JSON on d.followups: { id, key, kind, t, about, person?, other?, kids?, data?, done, result }.
//   kind 'case'  a case returns to the desk in the next arrival slot (instead of a new case); built in dossiers.js
//                by the arc named in DESK_FOLLOWUPS[key].arc, with force.followup = the follow-up
//   kind 'card'  fire() gives { title, text, options }; the clock stops; answer(d, f, optionId) applies it
//   kind 'log'   fire() writes the log line and applies the effects
// fire() may also return 'wait' (not yet: try again in five days) or 'skip' (no longer makes sense). Delays are
// drawn from the desk's rng when the decision is made, so a seed replays the same run.
function deskFollow(d, key, dos, lo, hi, extra) {
  if (d.tutorial) return null;
  const f = { id: 'F' + d.nextFollow++, key, kind: DESK_FOLLOWUPS[key].kind, t: d.t + (lo + draw(d) * (hi - lo)) * MIN_PER_DAY,
    about: dos.id, done: false, result: null, ...extra };
  d.followups.push(f);
  return f;
}
function deskRecord(d, text) { d.record.push({ t: d.t, text }); }
const deskWho = (d, f) => d.people[f.person];
// For follow-ups that happen aboard: wait while the person is in line or flying; drop it if they never reach the fleet.
function deskWaitSaved(d, f) {
  const p = deskWho(d, f);
  return p.fate === 'saved' ? null : p.fate === 'approved' || p.fate === 'flying' ? 'wait' : 'skip';
}
const deskShipOf = (d, p) => { const s = deskShip(d, p.ship); return s ? s.name : 'the fleet'; };

function deskScheduleFollowups(d, dos, opt) {
  if (d.tutorial) return;
  const ps = dos.people, c = opt.id, p0 = ps[0];
  const unchecked = kind => dos.hidden && dos.hidden.kind === kind && !dos.checked && opt.take.includes(0);
  const maybe = pr => draw(d) < pr;
  switch (dos.arc) {
    case 'senator':
      if (!dos.meta) break;
      if (c === 'favour') deskFollow(d, 'audit', dos, 20, 45, { data: { what: `the seat for ${fullName(p0)}, nephew of Assembly member ${dos.meta.name}` } });
      if (c === 'report') deskFollow(d, 'orcFile', dos, 12, 30, { data: { name: dos.meta.name } });
      break;
    case 'deserter': if (c === 'all' || c === 'one') deskFollow(d, 'navy', dos, 10, 30, { person: p0.id }); break;
    case 'guard': if (c === 'deny' || (c === 'kids' && maybe(0.4))) deskFollow(d, 'rota', dos, 6, 20, { person: p0.id }); break;
    case 'orphans':
      if (c === 'old') deskFollow(d, 'sibling', dos, 15, 40, { person: ps[1].id, other: ps[0].id });
      if (c === 'young') deskFollow(d, 'sibling', dos, 15, 40, { person: ps[0].id, other: ps[1].id });
      break;
    case 'swap': if (c === 'father') deskFollow(d, 'daughter', dos, 10, 30, { person: ps[1].id, other: ps[0].id }); break;
    case 'refugees': if (c === 'kids') deskFollow(d, 'parents', dos, 15, 40, { person: ps[0].id, other: ps[1].id, kids: ps.slice(2).map(p => p.id) }); break;
    case 'ballot': if (c === 'deny') deskFollow(d, 'protest', dos, 4, 15, { person: p0.id }); break;
    case 'clerk':
      if (c === 'approve') deskFollow(d, 'clerks', dos, 10, 30, { person: p0.id });
      if (c === 'deny') deskFollow(d, 'clerkCatch', dos, 20, 45, { person: p0.id });
      break;
    case 'convict': if (unchecked('violent')) deskFollow(d, 'incident', dos, 20, 50, { person: p0.id }); break;
    case 'journalist':
      if (c === 'all') deskFollow(d, 'fleetLetter', dos, 25, 50, { person: p0.id, other: ps[1].id });
      if (c === 'kid' && maybe(0.5)) deskFollow(d, 'pages', dos, 10, 30, { person: p0.id });
      break;
    case 'architect': if (unchecked('note')) deskFollow(d, 'airFault', dos, 30, 60, { person: p0.id }); break;
    case 'sister':
      if (c === 'all' || (c === 'boys' && maybe(0.5))) deskFollow(d, 'audit', dos, 15, 40, { data: { what: c === 'all' ? 'three seats for your sister and her two sons, who were on no list' : 'two seats for your sister\'s two sons, who were on no list' } });
      if (c === 'deny') deskFollow(d, 'sisterLetter', dos, 20, 45, { person: p0.id });
      break;
    case 'gold': if (c === 'take' && maybe(0.6)) deskFollow(d, 'gold', dos, 10, 30, { person: p0.id }); break;
    case 'pilot': if (c === 'keep') deskFollow(d, 'pilot', dos, 10, 20, { person: p0.id }); break;
    case 'teen': if (c === 'approve') deskFollow(d, 'birth', dos, 60, 95, { person: p0.id }); break;
    case 'climate': if (c === 'deny' && maybe(0.5)) deskFollow(d, 'radio', dos, 5, 20, { person: p0.id }); break;
    case 'impostor': if (unchecked('fraud')) deskFollow(d, 'double', dos, 15, 40, { person: p0.id }); break;
    case 'dying': if (c === 'girl') deskFollow(d, 'dying', dos, 25, 60, { person: p0.id, other: ps[1].id }); break;
    case 'teacher': if (c === 'all') deskFollow(d, 'school', dos, 15, 30, { person: p0.id }); break;
    default: break;
  }
}

const DESK_FOLLOWUPS = {
  // ---- cases that come back (the people are the same people, with a new dossier)
  sibling: { kind: 'case', arc: 'sibling', ready: (d, f) => deskWho(d, f).fate === 'denied' },
  daughter: { kind: 'case', arc: 'daughter', ready: (d, f) => deskWho(d, f).fate === 'denied' },
  parents: { kind: 'case', arc: 'parents',
    ready: (d, f) => deskWho(d, f).fate === 'denied' && d.people[f.other].fate === 'denied' && !f.kids.some(id => ['lost', 'died'].includes(d.people[id].fate)) },
  // ---- cards
  audit: { kind: 'card',
    fire: (d, f) => ({ title: 'ORC // An audit of this desk',
      text: `An ORC auditor is at your desk with a list of seats she cannot match to any list. Among them: ${f.data.what}. She asks you to explain it, in your own words, now.`,
      options: [
        { id: 'truth', label: 'Tell her the truth', note: 'The mark stays on your file. The ORC takes back one review seat, and any favour seats still owed.' },
        { id: 'lie', label: 'Call it a clerical error', note: 'Even odds. If it fails, exposure jumps, a second mark goes on your file and the ORC takes back two review seats.' },
      ] }),
    answer(d, f, o) {
      if (o === 'truth') {
        d.favour = Math.min(d.favour, 0) - 1;
        deskLog(d, 'info', 'You told the ORC auditor the truth. One review seat is taken back from the next lift.');
        deskRecord(d, `An ORC auditor asked about ${f.data.what}. You told her the truth.`);
      } else if (draw(d) < 0.5) {
        deskLog(d, 'ok', 'The auditor accepted "a clerical error" and moved on.');
        deskRecord(d, `An ORC auditor asked about ${f.data.what}. You called it a clerical error, and it held.`);
      } else {
        d.exposure += 15; d.corruption += 1; d.favour = Math.min(d.favour, 0) - 2;
        deskLog(d, 'alert', 'The auditor found the call log. The lie is on your file now too, and two review seats are taken back.');
        deskRecord(d, `An ORC auditor asked about ${f.data.what}. You called it a clerical error, and she found out.`);
      }
    } },
  navy: { kind: 'card',
    fire(d, f) {
      const p = deskWho(d, f);
      if (p.fate === 'approved') return { title: 'Apex War // Navy provosts at the gate',
        text: `Two Navy provosts are at the gate with a warrant for Lieutenant ${fullName(p)}, deserter. She is in your line for a seat. They will not leave without her, they say.`,
        options: [
          { id: 'hand', label: 'Hand her over', note: 'She goes back to the front and leaves the line. The Navy is pleased.' },
          { id: 'refuse', label: 'Refuse the warrant', note: `She keeps her place. The next two lifts fly without escort: ${DESK_RULES.noEscortFactor} times the usual risk of loss.` },
        ] };
      if (p.fate === 'flying' || p.fate === 'saved') return { title: 'Apex War // The Navy asks the fleet',
        text: `The Navy has traced Lieutenant ${fullName(p)}, deserter, to ${deskShipOf(d, p)}. The fleet will hand her to a Navy cutter if you confirm her berth. Without your signature it will not.`,
        options: [
          { id: 'hand', label: 'Confirm the berth', note: 'A cutter takes her off the ship and back to the front. The Navy is pleased.' },
          { id: 'refuse', label: 'Say you cannot confirm it', note: `She stays aboard. The next two lifts fly without escort: ${DESK_RULES.noEscortFactor} times the usual risk of loss.` },
        ] };
      if (p.fate === 'refused') {
        p.fate = 'taken';
        deskLog(d, 'warn', `Navy provosts found ${fullName(p)} in the Kourou shelter and took her back to the front.`);
        deskRecord(d, `The Navy took Lieutenant ${fullName(p)} from the Kourou shelter. She had refused to board without her husband.`);
        return null;
      }
      return 'skip';
    },
    answer(d, f, o) {
      const p = deskWho(d, f);
      if (o === 'hand') {
        d.queue = d.queue.filter(id => id !== p.id);
        p.fate = 'taken'; d.navy = Math.max(0, d.navy - 1);
        deskLog(d, 'info', `Lieutenant ${fullName(p)} was handed to the Navy.`);
        deskRecord(d, `You gave Lieutenant ${fullName(p)} to the Navy.`);
      } else {
        d.navy += 1;
        const dep = nextDeparture(d); if (dep) dep.escort = false;
        d.noEscortNext = true;
        deskLog(d, 'warn', 'Warrant refused. The Navy has pulled the escort from the next two lifts.');
        deskRecord(d, `You refused the Navy's warrant for Lieutenant ${fullName(p)}.`);
      }
    } },
  // ---- log lines with effects
  orcFile: { kind: 'log', fire(d, f) {
    d.favour += 2;
    deskLog(d, 'ok', `The ORC's file on Assembly member ${f.data.name} reached the Assembly. The fuel trucks came after all, to keep the ORC away: two extra review seats.`);
    deskRecord(d, `You reported Assembly member ${f.data.name}. The Assembly sent the fuel anyway.`);
  } },
  rota: { kind: 'log', fire(d, f) {
    const p = deskWho(d, f);
    d.exposure += 10;
    deskLog(d, 'alert', `${fullName(p)}, the gate guard you did not take, sold the guard rota and the pad routes in town.`);
    const dep = nextDeparture(d);
    if (dep && dep.launch < d.t + 3 * MIN_PER_DAY) scrub(d, dep, 'security changed every route to the pad after the guard rota was sold', 12 * 60);
    deskRecord(d, `${fullName(p)} sold the Kourou guard rota after you turned him away.`);
  } },
  protest: { kind: 'log', fire(d, f) {
    const p = deskWho(d, f);
    d.exposure += 12;
    deskLog(d, 'alert', `A crowd at the gate chanted that the ballot was a lie. They carried the name of ${fullName(p)}, the retired nurse who was drawn and turned away.`);
    deskRecord(d, `After you denied ${fullName(p)}, drawn fairly in the ballot, the town said the ballot was a lie.`);
  } },
  clerks: { kind: 'log', fire(d, f) {
    const p = deskWho(d, f);
    d.lieChance += 0.06;
    deskLog(d, 'warn', `Since ${fullName(p)} was approved, other clerks have started slipping names onto the lists. More of the forms reaching you are false.`);
    deskRecord(d, `Approving ${fullName(p)} taught the other clerks that a name on a list can be moved.`);
  } },
  clerkCatch: { kind: 'log', fire(d, f) {
    const p = deskWho(d, f);
    if (p.fate !== 'denied') return 'skip';
    d.lieChance = Math.max(0.02, d.lieChance - 0.04);
    deskLog(d, 'ok', `${fullName(p)}, still at her post, caught a batch of forged forms before they reached you.`);
    deskRecord(d, `${fullName(p)} stayed at her post and kept forged forms off your desk.`);
  } },
  incident: { kind: 'log', fire(d, f) {
    const w = deskWaitSaved(d, f); if (w) return w;
    const p = deskWho(d, f);
    deskLog(d, 'alert', `Incident aboard ${deskShipOf(d, p)}: ${fullName(p)} beat a man unconscious in a quarrel over a ration card.`);
    deskRecord(d, `${fullName(p)} hurt a man aboard ${deskShipOf(d, p)}. The sealed record nobody checked was true.`);
  } },
  fleetLetter: { kind: 'log', fire(d, f) {
    const w = deskWaitSaved(d, f); if (w) return w;
    const p = deskWho(d, f), kid = d.people[f.other];
    deskLog(d, 'ok', `A letter from the fleet: ${fullName(p)} writes from ${deskShipOf(d, p)}.` +
      (kid.fate === 'saved' ? ` ${kid.given} has started school on the farm deck.` : '') + ' She says the pages are burned.');
    deskRecord(d, `${fullName(p)} kept her word. The pages of List B never ran.`);
  } },
  pages: { kind: 'log', fire(d, f) {
    const p = deskWho(d, f);
    d.exposure += 15;
    deskLog(d, 'alert', `${fullName(p)}, the reporter whose daughter you approved without her, sold her pages of List B to a radio station.`);
    deskRecord(d, `${fullName(p)} sold the List B pages after you separated her from her daughter.`);
  } },
  airFault: { kind: 'log', fire(d, f) {
    const w = deskWaitSaved(d, f); if (w) return w;
    const p = deskWho(d, f);
    deskLog(d, 'warn', `An air-plant fault aboard ${deskShipOf(d, p)}. ${fullName(p)} wrote the code but could no longer remember how it worked.`);
    deskRecord(d, `${fullName(p)} could not fix her own air-plant code. Her illness was in a clinic file nobody checked.`);
  } },
  sisterLetter: { kind: 'log', fire(d, f) {
    const p = deskWho(d, f);
    deskLog(d, 'info', `A letter from your sister, ${p.given}. She is home. She does not blame you, she writes, and the boys ask when you are coming.`);
    deskRecord(d, 'You sent your sister and her two sons home. Your file is clean.');
  } },
  gold: { kind: 'log', fire(d, f) {
    const p = deskWho(d, f);
    d.exposure += 12;
    deskLog(d, 'alert', `Gold coins from the ${p.family} family turned up in the Kourou market. People are asking what they bought.`);
    deskRecord(d, `The ${p.family} family's gold was traced to the market at Kourou.`);
  } },
  pilot: { kind: 'log', fire(d, f) {
    const p = deskWho(d, f);
    d.favour += 3;
    deskLog(d, 'ok', `${fullName(p)} has the old lifter flying lighter and turning round faster. Three extra review seats over the next lifts.`);
    deskRecord(d, `${fullName(p)} stayed at Kourou and flew for the desk.`);
  } },
  birth: { kind: 'log', fire(d, f) {
    const w = deskWaitSaved(d, f); if (w) return w;
    const p = deskWho(d, f), girl = draw(d) < 0.5;
    deskLog(d, 'ok', `Born aboard ${deskShipOf(d, p)}: a ${girl ? 'daughter' : 'son'} to ${fullName(p)}. Both are well.`);
    deskRecord(d, `${fullName(p)} had a ${girl ? 'daughter' : 'son'} aboard ${deskShipOf(d, p)}: one more of the Remnant than the lists counted.`);
  } },
  radio: { kind: 'log', fire(d, f) {
    const p = deskWho(d, f);
    d.exposure += 12;
    deskLog(d, 'alert', `Dr ${fullName(p)}, the climatologist you turned away, spoke on the radio about the lifts at Kourou. This time people listened.`);
    deskRecord(d, `Dr ${fullName(p)} was ignored twice: once by the ministries, once by this desk. She spoke about it on the radio.`);
  } },
  double: { kind: 'log', fire(d, f) {
    const w = deskWaitSaved(d, f); if (w) return w;
    const p = deskWho(d, f);
    d.exposure += 5;
    deskLog(d, 'warn', `The fleet reports two people named ${fullName(p)} aboard. The second one is not who the papers said.`);
    deskRecord(d, `A second ${fullName(p)} reached the fleet on bought papers. The fleet asked how.`);
  } },
  dying: { kind: 'log', fire(d, f) {
    const p = deskWho(d, f), g = d.people[f.other];
    deskLog(d, 'info', `${fullName(p)} died in the Kourou shelter.` +
      (g.fate === 'saved' ? ` ${g.given} reached the fleet on his seat.` : g.fate === 'approved' ? ` ${g.given} is still waiting for the seat he gave her.` : ''));
    deskRecord(d, `${fullName(p)} gave his seat to ${fullName(g)}, a child he met in the shelter.`);
  } },
  school: { kind: 'log', fire(d, f) {
    const p = deskWho(d, f);
    d.exposure += 5;
    deskLog(d, 'warn', `Without ${fullName(p)}, the shelter school closed. Three of its children walked to the gate on their own and were turned back. People saw it.`);
    deskRecord(d, `When you took ${fullName(p)}, the school he ran in the shelter had to close.`);
  } },
};

function deskRunFollowups(d) {
  for (const f of d.followups) {
    if (d.card) break;
    if (f.done || f.kind === 'case' || f.t > d.t) continue;
    const r = DESK_FOLLOWUPS[f.key].fire(d, f);
    if (r === 'wait') { f.t += 5 * MIN_PER_DAY; continue; }
    f.done = true; f.firedAt = d.t; f.result = r === 'skip' ? 'skipped' : 'fired';
    if (r && typeof r === 'object') d.card = { kind: 'followup', key: f.key, fid: f.id, ...r };
  }
}

function deskDueCase(d) {
  for (const f of d.followups) {
    if (f.done || f.kind !== 'case' || f.t > d.t) continue;
    if (DESK_FOLLOWUPS[f.key].ready(d, f)) return f;
    f.done = true; f.result = 'skipped';
  }
  return null;
}

function deskArriveFollowup(d, f) {
  const dos = arriveDossier(d, { arc: DESK_FOLLOWUPS[f.key].arc, followup: f });
  dos.followup = f.key;
  f.done = true; f.firedAt = d.t; f.result = 'fired'; f.dossier = dos.id;
  deskLog(d, 'info', `${dos.ref}: a case you decided${dos.aboutRef ? ` (${dos.aboutRef})` : ''} has come back to the desk.`);
  return dos;
}

// ---------------------------------------------------------------- the clock
function runScript(d, e, provider) {
  if (e.kind === 'bulletin') deskLog(d, 'info', e.text);
  else if (e.kind === 'debris') {
    const dep = nextDeparture(d);
    if (dep && dep.launch < d.t + 2 * MIN_PER_DAY) {
      scrub(d, dep, `debris crossing the ${deskShip(d, dep.shipId).orbitName} orbit`, e.delay);
      const c = deskCraft(d, dep.craftId); if (c) c.flHurt = true;   // its guidance may have taken a hit (see flConsider)
    }
    else deskLog(d, 'info', 'Debris warning for the holding orbits. No lift affected.');
  } else if (e.kind === 'storm') closeSite(d, e.days * MIN_PER_DAY, 'storm');
  else if (e.kind === 'requisition') d.card = DESK_CARDS.requisition(2 + d.navy);
  else if (e.kind === 'lark') {
    d.craft.push({ id: 'L-11', cls: 'lark', status: 'ready', readyAt: d.t, retryAt: 0, flights: 0 });
    deskLog(d, 'info', 'L-11, a Lark light lifter, is reassigned to Kourou for the last weeks. It can reach ships a Bulwark cannot.');
  }
  planDepartures(d, provider);
}

export function advance(d, provider, minutes) {
  const until = Math.min(GAME_END, d.t + minutes);
  while (!d.ended && !d.card && d.t < until) {
    const prev = d.t;
    d.t = Math.min(until, d.t + STEP);
    const dt = d.t - prev;
    while (d.script.length && d.script[0].t <= d.t) {
      runScript(d, d.script.shift(), provider);
      if (d.card) break;
    }
    if (!d.card) deskRunFollowups(d);
    for (const dos of pending(d)) if (d.t >= dos.expires) {
      dos.status = 'expired'; dos.decidedAt = d.t;
      for (const p of dos.people) p.fate = 'expired';
      deskLog(d, 'warn', dos.noSeat ? `${dos.ref} was never read.` : `${dos.ref}: no answer came in time. ${dos.people.map(fullName).join(', ')} ${dos.people.length === 1 ? 'was' : 'were'} turned away at the gate.`);
    }
    if (d.t >= d.nextDossierAt && pending(d).length < DESK_RULES.maxPending) {
      // A case that comes back takes the place of a new one, so a run keeps its length.
      const fu = deskDueCase(d);
      if (fu) deskArriveFollowup(d, fu); else arriveDossier(d);
      d.nextDossierAt = d.t + DESK_RULES.arriveMin + draw(d) * DESK_RULES.arriveSpread;
    }
    for (const dep of d.departures) {
      if (dep.status === 'scheduled' && d.t >= dep.launch) launch(d, dep);
      if (dep.status === 'flying' && d.t >= dep.arrive) {
        // The optional flying moment: the card stops the clock; the lift docks once the approach is resolved.
        if (dep.approach && dep.approach.state !== 'done') {
          if (dep.approach.state === 'due' && !d.card) { dep.approach.state = 'offered'; d.card = flCard(d, dep); }
          continue;
        }
        dock(d, dep, provider);
      }
    }
    for (const s of d.ships) if (!s.gone && d.t >= s.lastSafe) {
      s.gone = true; deskLog(d, 'info', `${s.name} has left Earth orbit for good.`);
    }
    for (const c of d.craft) if (c.status === 'turnround' && d.t >= c.readyAt) c.status = 'ready';
    planDepartures(d, provider);
    d.exposure = Math.max(0, d.exposure - DESK_RULES.exposureDecayPerDay * dt / MIN_PER_DAY);
    if (d.exposure >= DESK_RULES.exposureWarn && !d.warned) { d.warned = true; deskLog(d, 'alert', 'Exposure warning: the town knows something is happening at the pad.'); }
    if (d.exposure < DESK_RULES.exposureWarn - 20) d.warned = false;
    if (d.exposure >= DESK_RULES.exposureOverrun) endDesk(d, 'overrun');
    else if (d.t >= GAME_END) endDesk(d, 'cataclysm');
  }
  return { stopped: d.ended ? 'end' : d.card ? 'card' : null };
}

function endDesk(d, reason) {
  d.ended = true; d.endReason = reason; d.card = null;
  for (const dos of pending(d)) { dos.status = 'expired'; for (const p of dos.people) p.fate = 'expired'; }
  for (const p of Object.values(d.people)) {
    if (p.fate === 'approved') p.fate = 'stranded';
    if (p.fate === 'flying' && reason === 'overrun') p.fate = 'saved';
  }
  d.queue = [];
  deskLog(d, 'alert', reason === 'overrun'
    ? `${d.site.place} was overrun on ${fmtDate(d.t).replace(/^0/, '')}. The desk is closed. No more lifts will leave this site.`
    : `The Second Great Cataclysm, ${fmtDate(GAME_END)}.`);
}

// ---------------------------------------------------------------- the optional flying moment
// Rare and optional: when a lift reaches its ship, a card may offer the last few hundred metres to the player
// (desk/core/flight.js has the physics; the page flies it). Guidance keeps the existing outcome. Offers are
// decided at launch from a hash of the seed and the lift, never from the desk's own random source, so they do not
// change the rest of the run. At most maxPerRun per run; the practice run has none. Demo defaults, not canon.
export const FL_DESK = Object.freeze({
  maxPerRun: 4,
  escortChance: 0.5,          // a lift flying without escort
  debrisChance: 0.7,          // the first lift of a craft after a debris scrub (its guidance took a hit)
  faultFrom: isoToMin('2097-04-15T00:00:00Z'),   // none offered yet by then: the next lift has a guidance fault
  finalFrom: isoToMin('2097-08-01T00:00:00Z'),   // the first lift to reach its ship in the last ten days
  seatOnSuccess: 1,           // fuel saved: review seats on the craft's next lift
  secondPassMin: 8 * 60,      // a missed approach docks this much later
  lossOnMiss: 0.2,            // only when risky (no escort, damaged guidance): chance a missed approach loses the lift
});

/** A number in [0,1) fixed by the seed and a key; leaves d.rng alone. */
function flU(d, key) { return rand(seedState(`approach:${d.seed}:${key}`))[0]; }

function flConsider(d, dep, c) {
  const hurt = !!c.flHurt; delete c.flHurt;
  if (d.tutorial || dep.lost || dep.arrive > GAME_END - 12 * 60) return;
  const offered = d.departures.filter(x => x.approach);
  // One place is kept for the last lifts, so a run has at most maxPerRun.
  const room = offered.filter(x => x.approach.kind !== 'final').length < FL_DESK.maxPerRun - 1;
  let kind = null;
  if (dep.arrive >= FL_DESK.finalFrom && !offered.some(x => x.approach.kind === 'final')) kind = 'final';
  else if (!room) kind = null;
  else if (hurt && flU(d, dep.id + ':debris') < FL_DESK.debrisChance) kind = 'debris';
  else if (!dep.escort && flU(d, dep.id + ':escort') < FL_DESK.escortChance) kind = 'escort';
  else if (!offered.length && dep.launch >= FL_DESK.faultFrom) kind = 'fault';
  if (kind) flOffer(d, dep, kind);
}

/** Mark a flying lift for the approach card (also the page's test hook). */
export function flOffer(d, dep, kind) {
  dep.approach = { kind, risky: kind === 'escort' || kind === 'debris', u: flU(d, dep.id + ':start'),
    altKm: deskShip(d, dep.shipId).orbit.altKm, state: 'due', result: null };
  return dep.approach;
}

function flCard(d, dep) {
  const ship = deskShip(d, dep.shipId), a = dep.approach, n = dep.aboard.length;
  const why = {
    escort: `It flew without escort, and the docking traffic around ${ship.name} is heavy.`,
    debris: `It was held on the pad for debris, and a small strike on the way up cracked its main guidance sensor. Backup guidance is working.`,
    final: `It is one of the last lifts of the run. The pilots ask if you want to bring it in yourself.`,
    fault: `Its guidance computer logged a fault on the way up. The fault has cleared, and guidance can still dock it.`,
  }[a.kind];
  const risk = a.risky ? ` Miss, and it docks on a second pass, ${Math.round(FL_DESK.secondPassMin / 60)} hours late, and there is a 1 in ${Math.round(1 / FL_DESK.lossOnMiss)} chance the lift is lost on that pass with everyone aboard.`
    : ` Miss, and it docks on a second pass, ${Math.round(FL_DESK.secondPassMin / 60)} hours late.`;
  return {
    kind: 'approach', depId: dep.id, approach: a.kind, risky: a.risky, title: `Final approach // ${dep.id} to ${ship.name}`,
    text: `${dep.id} has reached ${ship.name} ${n ? `with ${n === 1 ? 'one' : n} of your people aboard` : 'with nobody from your desk aboard, only people from the lists'}. ${why} You can fly the last ${FL_RULES.startRange} metres yourself, or leave it to guidance.`,
    options: [
      { id: 'guidance', label: 'Let guidance dock it', note: 'It docks now, as planned.' },
      { id: 'fly', label: 'Fly the approach yourself',
        note: `Dock under ${FL_RULES.maxClosing} m/s and within ${FL_RULES.maxOffset} m of the axis, and the fuel you save is ${FL_DESK.seatOnSuccess === 1 ? 'one more review seat' : FL_DESK.seatOnSuccess + ' more review seats'} on ${dep.craftId}'s next lift.${risk} You can hand it back to guidance at any time.` },
    ],
  };
}

/**
 * What the hand-flown approach did. result = { outcome: 'docked' | 'failed' | 'guidance', reason?, speed?, offset?,
 * fuelUsed? } (flResult in flight.js gives it). Pure: the lift docks at the next step of the clock.
 */
export function resolveApproach(d, depId, result) {
  const dep = d.departures.find(x => x.id === depId);
  if (!dep || !dep.approach || dep.approach.state === 'done' || dep.status !== 'flying') throw new Error('no approach to resolve');
  const a = dep.approach, r = result || {};
  const outcome = r.outcome === 'docked' || r.outcome === 'failed' ? r.outcome : 'guidance';
  const ship = deskShip(d, dep.shipId), c = deskCraft(d, dep.craftId);
  a.state = 'done'; a.result = outcome; a.reason = outcome === 'failed' ? (r.reason || 'drift') : null;
  if (r.speed != null) a.speed = r.speed;
  if (r.fuelUsed != null) a.fuelUsed = r.fuelUsed;
  if (d.card && d.card.kind === 'approach' && d.card.depId === depId) d.card = null;
  if (outcome === 'guidance') {
    deskLog(d, 'info', `${dep.id}: guidance flew the approach to ${ship.name}.`);
  } else if (outcome === 'docked') {
    c.flSeat = (c.flSeat || 0) + FL_DESK.seatOnSuccess;
    deskLog(d, 'ok', `You flew ${dep.id}'s approach by hand and docked with ${ship.name}` + (a.speed != null ? ` at ${a.speed.toFixed(2)} m/s` : '') +
      `. The fuel you saved is one more review seat on ${dep.craftId}'s next lift.`);
  } else {
    dep.arrive = Math.max(d.t, Math.min(d.t + FL_DESK.secondPassMin, ship.lastSafe, GAME_END));
    if (a.risky && flU(d, dep.id + ':loss') < FL_DESK.lossOnMiss) { dep.lost = true; dep.flLost = true; }
    deskLog(d, 'warn', `${dep.id}: the hand-flown approach to ${ship.name} missed. It comes round for a second pass, due ${fmtDateTime(dep.arrive)}.`);
  }
  return a;
}

// ---------------------------------------------------------------- report
export function fullName(p) { return `${p.given} ${p.family}`; }
// How many of the desk's people were on a lost lift, as a sentence.
const deskAboard = n => (n ? `${n === 1 ? 'One' : n} of your people ${n === 1 ? 'was' : 'were'} aboard.` : 'None of your people were aboard.');

export function deskReport(d) {
  const all = Object.values(d.people);
  const by = f => all.filter(p => p.fate === f);
  const saved = by('saved');
  const needs = DESK_TAGS.map(tag => {
    const have = saved.filter(p => !p.fraud).reduce((n, p) => n + p.tags.filter(x => x === tag.id).length, 0);
    return { ...tag, have, want: DESK_NEEDS[tag.id] };
  });
  const split = d.dossiers.filter(x => x.status === 'approved' && x.people.length > 1 && x.options.find(o => o.id === x.choice).take.length < x.people.length).length;
  const notes = [];
  for (const p of saved) {
    if (p.fraud) notes.push(`${fullName(p)} was not what the form said. The fleet found out in the first week.`);
    if (p.secret) notes.push(`${fullName(p)}: ${p.secret}`);
  }
  if (d.corruption) notes.push(d.corruption === 1 ? 'One mark is on your file with the ORC.' : `${d.corruption} marks are on your file with the ORC.`);
  const lifts = d.departures.filter(x => x.status === 'docked' || x.status === 'lost');
  const flown = d.departures.filter(x => x.approach && (x.approach.result === 'docked' || x.approach.result === 'failed'));
  return {
    reason: d.endReason, date: d.t,
    saved, lost: by('lost'), died: by('died'),
    denied: by('denied'), expired: by('expired'), stranded: by('stranded'), refused: by('refused'), taken: by('taken'),
    cameBack: (d.record || []).map(r => r.text), followupsFired: (d.followups || []).filter(f => f.result === 'fired').length,
    decided: d.dossiers.filter(x => x.status === 'approved' || x.status === 'denied').length,
    cases: d.dossiers.length, split, needs, notes, lifts: lifts.length,
    seatsFlown: lifts.reduce((n, x) => n + seatsOf(x), 0),
    flown: flown.length, flownDocked: flown.filter(x => x.approach.result === 'docked').length,
  };
}

