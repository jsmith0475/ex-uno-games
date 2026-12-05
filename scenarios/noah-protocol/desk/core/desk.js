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
//   newDesk({ seed, provider, tutorial: true }) -> a guided desk: no cases or events arrive by themselves and
//   nothing expires; the page adds fixed cases with addCase(desk, force) and the Navy card with raiseCard(desk).
import { GAME_END, MIN_PER_DAY, fmtDate, fmtDateTime, isoToMin } from '../../core/time.js';
import { seedState, draw, int } from '../../core/random.js';
import { CRAFT_CLASSES, START_SHIPS, unloadMin } from '../../core/vessels.js';
import { LIFT_SITES, FLEET_ORBITS } from '../../../../world/places.js';
import { makeDossier, checkDossier, DESK_TAGS } from './dossiers.js';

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
  return d;
}

function deskLog(d, tone, text) { d.log.push({ t: d.t, tone, text }); if (d.log.length > 300) d.log.splice(0, d.log.length - 300); }
const deskShip = (d, id) => d.ships.find(s => s.id === id);
const deskCraft = (d, id) => d.craft.find(c => c.id === id);
export const pending = d => d.dossiers.filter(x => x.status === 'pending');
export function nextDeparture(d) {
  return d.departures.filter(x => x.status === 'scheduled').sort((a, b) => a.launch - b.launch)[0] || null;
}
export function seatsOf(dep) { return Math.max(0, dep.seats + dep.bonus - dep.req); }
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
  ['2097-03-10T00:00:00Z', 'Apex War: the front moves to the Earth-Moon space. Navy escorts are spread thin.'],
  ['2097-04-05T00:00:00Z', 'Freeze bulletin: sea ice reaches the Bay of Biscay in April for the first time on record.'],
  ['2097-05-01T00:00:00Z', 'ORC circular: the fleet reports berths filling faster than plan. Review seats will tighten after July.'],
  ['2097-06-01T00:00:00Z', 'Freeze bulletin: the Kourou shelter holds three times its rated number. The gate queue is two kilometres long.'],
  ['2097-07-10T00:00:00Z', 'ORC circular: the last fleet ships leave between 20 July and 8 August. No lift will be flown that cannot dock before its ship leaves.'],
  ['2097-08-01T00:00:00Z', 'Tracking note: the Cataclysm is now certain to the hour. Ten days.'],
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
      deskLog(d, 'warn', `${c.id}: no window in the next three days leaves spare seats. Trying again tomorrow.`);
      continue;
    }
    const bonus = Math.min(2, d.favour); d.favour -= bonus;
    const req = d.reqPending; d.reqPending = 0;
    const dep = {
      id: 'LFT-' + String(d.nextDep++).padStart(3, '0'), craftId: c.id, cls: c.cls, shipId: best.ship.id,
      launch: best.w.launch, arrive: best.w.arrive, dv: best.w.dv.total, dvMax: cls.dvMax, pass: best.w.pass,
      seats: best.seats, bonus, req, escort: !d.noEscortNext, aboard: [], status: 'scheduled', provider: best.w.provider,
      lost: false,
    };
    d.noEscortNext = false;
    d.departures.push(dep);
  }
}

function scrub(d, dep, why, delay) {
  dep.status = 'scrubbed'; dep.note = why;
  const c = deskCraft(d, dep.craftId); if (c) c.retryAt = d.t + (delay || 0);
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
  const names = boarded.map(id => fullName(d.people[id]));
  deskLog(d, 'ok', `${dep.id} lifted for ${ship.name} with ${boarded.length} of your people` + (names.length ? `: ${names.join(', ')}.` : '.') + (dep.escort ? '' : ' No escort.'));
  for (const p of refused) deskLog(d, 'warn', `${fullName(p)} would not board alone. The seat went to the next in line.`);
}

function dock(d, dep, provider) {
  const ship = deskShip(d, dep.shipId), c = deskCraft(d, dep.craftId), cls = CRAFT_CLASSES[dep.cls];
  if (dep.lost) {
    dep.status = 'lost';
    for (const id of dep.aboard) d.people[id].fate = 'lost';
    c.status = 'lost';
    deskLog(d, 'alert', `${dep.id} was lost on the way to ${ship.name}. ${dep.aboard.length} of your people were aboard.`);
    const id = (dep.cls === 'lark' ? 'L-' : 'B-') + String(10 + d.nextCraft++).padStart(2, '0');
    d.craft.push({ id, cls: dep.cls, status: 'turnround', readyAt: d.t + DESK_RULES.replacementDays * MIN_PER_DAY, retryAt: 0, flights: 0 });
    deskLog(d, 'info', `${id} is assigned to ${d.site.place} as a replacement, ready in ${DESK_RULES.replacementDays} days.`);
    return;
  }
  dep.status = 'docked';
  for (const id of dep.aboard) d.people[id].fate = 'saved';
  const sick = dep.aboard.map(id => d.people[id]).filter(p => p.contagious);
  if (sick.length) {
    const others = Object.values(d.people).filter(p => p.fate === 'saved' && p.ship === ship.id && !p.contagious);
    const n = Math.min(others.length, int(d, 1, 3));
    for (let i = 0; i < n; i++) { const p = others.splice(int(d, 0, others.length - 1), 1)[0]; p.fate = 'died'; p.diedOf = 'tuberculosis'; }
    deskLog(d, 'alert', `Tuberculosis aboard ${ship.name}, traced to ${fullName(sick[0])}. ${n} of your people died of it in the following weeks.`);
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
    dos.text = dos.text.replace('{deniedOn}', prev ? fmtDate(prev.decidedAt) : 'an earlier day');
  }
  for (const p of dos.people) { p.fate = 'pending'; p.dossier = dos.id; d.people[p.id] = p; }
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
      { id: 'refuse', label: 'Refuse', note: `The next lift flies without escort: ${DESK_RULES.noEscortFactor} times the usual risk of loss. The Navy remembers.` },
    ],
  }),
};

export function answerCard(d, optionId) {
  const c = d.card; if (!c) return;
  if (c.kind === 'requisition') {
    if (optionId === 'give') {
      const dep = nextDeparture(d);
      if (dep) dep.req += c.n; else d.reqPending += c.n;
      deskLog(d, 'info', `${c.n} seats given to the Navy.`);
    } else {
      const dep = nextDeparture(d);
      if (dep) dep.escort = false; else d.noEscortNext = true;
      d.navy += 1;
      deskLog(d, 'warn', 'Requisition refused. The next lift flies without escort.');
    }
  }
  d.card = null;
}

// ---------------------------------------------------------------- the clock
function runScript(d, e, provider) {
  if (e.kind === 'bulletin') deskLog(d, 'info', e.text);
  else if (e.kind === 'debris') {
    const dep = nextDeparture(d);
    if (dep && dep.launch < d.t + 2 * MIN_PER_DAY) scrub(d, dep, `debris crossing ${deskShip(d, dep.shipId).orbitName}`, e.delay);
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
    for (const dos of pending(d)) if (d.t >= dos.expires) {
      dos.status = 'expired'; dos.decidedAt = d.t;
      for (const p of dos.people) p.fate = 'expired';
      deskLog(d, 'warn', dos.noSeat ? `${dos.ref} was never read.` : `${dos.ref}: no answer came. ${dos.people.map(fullName).join(', ')} turned away at the gate.`);
    }
    if (d.t >= d.nextDossierAt && pending(d).length < DESK_RULES.maxPending) {
      arriveDossier(d);
      d.nextDossierAt = d.t + DESK_RULES.arriveMin + draw(d) * DESK_RULES.arriveSpread;
    }
    for (const dep of d.departures) {
      if (dep.status === 'scheduled' && d.t >= dep.launch) launch(d, dep);
      if (dep.status === 'flying' && d.t >= dep.arrive) dock(d, dep, provider);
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
    ? `${d.site.place} was overrun on ${fmtDate(d.t)}. The desk is closed. No more lifts will leave this site.`
    : `The Second Great Cataclysm, ${fmtDate(GAME_END)}.`);
}

// ---------------------------------------------------------------- report
export function fullName(p) { return `${p.given} ${p.family}`; }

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
  if (d.corruption) notes.push(`One seat went to a favour. The ORC has it on file.`);
  const lifts = d.departures.filter(x => x.status === 'docked' || x.status === 'lost');
  return {
    reason: d.endReason, date: d.t,
    saved, lost: by('lost'), died: by('died'),
    denied: by('denied'), expired: by('expired'), stranded: by('stranded'), refused: by('refused'),
    decided: d.dossiers.filter(x => x.status === 'approved' || x.status === 'denied').length,
    cases: d.dossiers.length, split, needs, notes, lifts: lifts.length,
    seatsFlown: lifts.reduce((n, x) => n + seatsOf(x), 0),
  };
}

