// The Noah Protocol: the evacuation game itself. Pure data and functions, no DOM; a game is a plain object that
// JSON.stringify saves and loadGame restores. The rendezvous provider is passed in, never stored.
//
//   newGame({ seed, sites, orbits })                 -> game
//   step(game, provider, minutes)                    -> { stopped: null | 'card' | 'end' } advance the clock
//   liftOptions(game, provider, craftId, shipId, opts) -> [WINDOW + { ok, why }] the windows for a plan
//   planLift(game, provider, { craftId, shipId, window, policy }) -> lift | throws
//   cancelLift(game, liftId); setStanding(game, craftId, on); setPolicy(game, id); ferry(game, craftId, siteId)
//   choose(game, cardId, optionId)                   answer a pending card
//   summary(game)                                    numbers for the screens and the end report
//   loadGame(json)                                   -> game (checks the version)
//
// Loop: PLAN (liftOptions / planLift, or standing orders) -> LIFT (launch, phasing, dock, unload) -> TURN ROUND
// (land, refit) -> RE-PLAN (an Interloper move voids windows; standing orders re-plan, the player is told) ->
// CHOOSE (loading order per lift, cards). The clock ends on 10 August 2097.
import { GAME_END, MIN_PER_DAY, fmtDate, fmtDateTime, isoToMin } from './time.js';
import { seedState, draw, int, chance } from './random.js';
import { CRAFT_CLASSES, START_CRAFT, START_SHIPS, unloadMin } from './vessels.js';
import { LISTS, loadPlan, listOutcome } from './lists.js';
import { makeScript, CARD_KINDS, cardText } from './events.js';

export const GAME_VERSION = 1;
const STEP_MAX = 5;                  // minutes per internal step
const EXPOSURE_PER_PAX = 1 / 40;     // a full Lark adds 3, a full Bulwark 12
const EXPOSURE_DECAY = 4;            // per day
const EXPOSURE_WARN = 70, EXPOSURE_OVERRUN = 100;
const STANDING_HORIZON = 3 * MIN_PER_DAY;
const FERRY_MIN = 14 * 60;           // moving a craft between sites by air (fiction: atmospheric hop)

export function newGame({ seed = 1, sites, orbits }) {
  const g = {
    version: GAME_VERSION, seed, rng: seedState('noah:' + seed), t: 0, ended: false,
    policy: 'households', overloadPending: null,
    sites: sites.map(s => ({ id: s.id, name: s.name, place: s.place || s.name, lat: s.lat, lon: s.lon,
      open: true, lost: false, closedUntil: 0, closeCause: null, exposure: 0, warned: false, lifted: 0 })),
    orbits: Object.fromEntries(orbits.map(o => [o.id, { id: o.id, name: o.name, incDeg: o.incDeg, raanDeg: o.raanDeg, altKm: o.altKm }])),
    ships: START_SHIPS.map(s => {
      const o = orbits.find(x => x.id === s.orbit);
      return { id: s.id, name: s.name, orbitId: s.orbit, berths: s.berths, aboard: 0, lastSafe: isoToMin(s.lastSafe),
        status: 'holding', rev: 0, offStationUntil: 0, shifted: false, home: null,
        orbit: { incDeg: o.incDeg, raanDeg: o.raanDeg, altKm: o.altKm, argLatDeg: s.argLatDeg, epochMin: 0 } };
    }),
    craft: START_CRAFT.map(([id, cls, site]) => ({ id, cls, siteId: site, status: 'ready', readyAt: 0, standing: false, liftId: null, flights: 0 })),
    lifts: [], nextLift: 1,
    pools: Object.fromEntries(LISTS.map(l => [l.id, l.start])),
    saved: { A: 0, B: 0, C: 0 }, lostPax: 0, stranded: 0,
    cards: [], nextCard: 1, log: [], escortRisk: false,
    script: [],
  };
  g.script = makeScript(g);
  for (const e of g.script) if ((e.kind === 'closure' || e.kind === 'siteLost') && !e.site) e.site = g.sites[int(g, 0, g.sites.length - 1)].id;
  log(g, 'info', `Lift operations open. ${g.ships.length} fleet ships holding; ${g.craft.length} drop-ships on the pads. The Second Great Cataclysm is due on ${fmtDate(GAME_END)}.`);
  return g;
}

export function loadGame(json) {
  const g = typeof json === 'string' ? JSON.parse(json) : json;
  if (!g || g.version !== GAME_VERSION) throw new Error('saved game is from another version');
  return g;
}

function log(g, tone, text) { g.log.push({ t: g.t, tone, text }); if (g.log.length > 400) g.log.splice(0, g.log.length - 400); }
const byId = (list, id) => list.find(x => x.id === id);
export const siteOf = (g, id) => byId(g.sites, id);
export const shipOf = (g, id) => byId(g.ships, id);
export const craftOf = (g, id) => byId(g.craft, id);
export const liftOf = (g, id) => byId(g.lifts, id);
export function craftClass(c) { return CRAFT_CLASSES[c.cls]; }
function siteOpenAt(s, t) { return !s.lost && t >= s.closedUntil; }

export function reservedBerths(g, ship) {
  return g.lifts.filter(l => l.shipId === ship.id && (l.status === 'planned' || l.status === 'ascending' || l.status === 'phasing'))
    .reduce((n, l) => n + (l.status === 'planned' ? l.seats : l.pax.A + l.pax.B + l.pax.C), 0);
}
export function freeBerths(g, ship) { return Math.max(0, ship.berths - ship.aboard - reservedBerths(g, ship)); }

// ---------------------------------------------------------------- planning
export function liftOptions(g, provider, craftId, shipId, { horizon = STANDING_HORIZON, from } = {}) {
  const c = craftOf(g, craftId), ship = shipOf(g, shipId), cls = craftClass(c), site = siteOf(g, c.siteId);
  const start = Math.max(from != null ? from : g.t, c.readyAt, g.t + 15);
  const ws = provider.windows({ site, orbit: ship.orbit, from: start, to: start + horizon });
  return ws.map(w => {
    let why = null;
    if (c.status === 'lost') why = 'Craft lost';
    else if (ship.status !== 'holding') why = `${ship.name} has left`;
    else if (w.dv.total > cls.dvMax) why = `Needs ${w.dv.total} m/s; a ${cls.short} has ${cls.dvMax}`;
    else if (w.arrive > ship.lastSafe) why = `Arrives after ${ship.name}'s last safe day`;
    else if (w.launch < ship.offStationUntil) why = `${ship.name} is off station`;
    else if (!siteOpenAt(site, w.open)) why = site.lost ? `${site.place} is lost` : `${site.place} is closed`;
    else if (freeBerths(g, ship) <= 0) why = `${ship.name} is full`;
    else if (w.arrive > GAME_END) why = 'Arrives after the Cataclysm';
    return { ...w, ok: !why, why };
  });
}

export function planLift(g, provider, { craftId, shipId, window, policy }) {
  const c = craftOf(g, craftId), ship = shipOf(g, shipId);
  if (!c || !ship) throw new Error('unknown craft or ship');
  if (c.status !== 'ready' && c.status !== 'turnround') throw new Error(`${c.id} is not free to plan`);
  if (c.liftId) throw new Error(`${c.id} already has a lift planned`);
  const opts = liftOptions(g, provider, craftId, shipId, { from: window.launch - 1, horizon: 2 });
  const w = opts.find(o => Math.abs(o.launch - window.launch) < 0.5);
  if (!w) throw new Error('that window is not available');
  if (!w.ok) throw new Error(w.why);
  const seats = Math.min(craftClass(c).pax, freeBerths(g, ship));
  const lift = { id: 'LFT-' + String(g.nextLift++).padStart(4, '0'), craftId, siteId: c.siteId, shipId, rev: ship.rev,
    window: w, policy: policy || g.policy, seats, pax: { A: 0, B: 0, C: 0 }, status: 'planned', risk: 1,
    undock: null, touchdown: null, landSite: null, note: null };
  g.lifts.push(lift); c.liftId = lift.id;
  return lift;
}

export function cancelLift(g, liftId, why) {
  const l = liftOf(g, liftId);
  if (!l || l.status !== 'planned') return false;
  l.status = 'scrubbed'; l.note = why || 'Cancelled';
  const c = craftOf(g, l.craftId); if (c && c.liftId === l.id) c.liftId = null;
  return true;
}
export function setStanding(g, craftId, on) { const c = craftOf(g, craftId); if (c) c.standing = !!on; }
export function setAllStanding(g, on) { for (const c of g.craft) if (c.status !== 'lost') c.standing = !!on; }
export function setPolicy(g, id) { g.policy = id; }
export function ferry(g, craftId, siteId) {
  const c = craftOf(g, craftId), s = siteOf(g, siteId);
  if (!c || !s || s.lost || c.status !== 'ready' || c.liftId || c.siteId === siteId) return false;
  c.status = 'ferry'; c.readyAt = g.t + FERRY_MIN; c.ferryTo = siteId;
  log(g, 'info', `${c.id} ferrying to ${s.place}; ready ${fmtDateTime(c.readyAt)}.`);
  return true;
}

function standingOrders(g, provider) {
  for (const c of g.craft) {
    if (!c.standing || c.liftId || (c.status !== 'ready' && c.status !== 'turnround')) continue;
    const site = siteOf(g, c.siteId);
    if (site.lost) continue;
    let best = null;
    for (const ship of g.ships) {
      if (ship.status !== 'holding' || freeBerths(g, ship) < craftClass(c).pax / 4) continue;
      for (const w of liftOptions(g, provider, c.id, ship.id)) {
        if (!w.ok) continue;
        if (!best || w.arrive < best.w.arrive) best = { ship, w };
        break;
      }
    }
    if (best) planLift(g, provider, { craftId: c.id, shipId: best.ship.id, window: best.w });
  }
}

// ---------------------------------------------------------------- cards
function addCard(g, kind, vars, extra) {
  const k = CARD_KINDS[kind];
  const card = { id: 'C' + g.nextCard++, kind, t: g.t, vars, ...extra };
  card.title = cardText(card, k.title); card.text = cardText(card, k.text);
  card.options = k.options.map(o => ({ id: o.id, label: cardText(card, o.label), effect: cardText(card, o.effect) }));
  g.cards.push(card);
  return card;
}
export function pendingCard(g) { return g.cards.find(c => !c.answer) || null; }

export function choose(g, cardId, optionId) {
  const card = g.cards.find(c => c.id === cardId);
  if (!card || card.answer) return false;
  if (!card.options.some(o => o.id === optionId)) throw new Error('no such option');
  card.answer = optionId;
  const v = card.vars || {};
  if (card.kind === 'draft') {
    if (optionId === 'comply') {
      const larks = g.craft.filter(c => c.cls === 'lark' && c.status !== 'lost').sort((a, b) => (a.liftId ? 1 : 0) - (b.liftId ? 1 : 0)).slice(0, 2);
      for (const c of larks) { if (c.liftId) cancelLift(g, c.liftId, 'Craft requisitioned'); if (c.status === 'ready' || c.status === 'turnround' || c.status === 'ferry') { c.status = 'lost'; c.lostWhy = 'Requisitioned by the navy'; } else c.requisition = true; }
      log(g, 'warn', `Two Larks requisitioned by the navy: ${larks.map(c => c.id).join(', ')}.`);
    } else { g.escortRisk = true; log(g, 'warn', 'Requisition refused. Escorts withdrawn from the Escort Track.'); }
  } else if (card.kind === 'overload') {
    const l = liftOf(g, card.liftId);
    if (optionId === 'accept' && l && l.status === 'planned') { l.seats += v.extra; l.risk *= 3; log(g, 'warn', `${l.id} overloaded by ${v.extra}.`); }
  } else if (card.kind === 'rumour') {
    const s = siteOf(g, card.siteId);
    if (optionId === 'standdown') {
      s.closedUntil = Math.max(s.closedUntil, g.t + 3 * MIN_PER_DAY); s.closeCause = 'stood down';
      for (const l of g.lifts) if (l.siteId === s.id && l.status === 'planned' && l.window.open < s.closedUntil) cancelLift(g, l.id, `${s.place} stood down`);
      log(g, 'info', `${s.place} stood down for 3 days.`);
    }
  } else if (card.kind === 'shipmove') {
    const ship = shipOf(g, card.shipId);
    if (optionId === 'return' && ship.home) {
      ship.orbit = { ...ship.home }; ship.rev++;
      ship.offStationUntil = g.t + 4 * MIN_PER_DAY; ship.shifted = false;
      voidLifts(g, ship, `${ship.name} burning back to station`);
      log(g, 'info', `${ship.name} burning back to station; no lifts until ${fmtDateTime(ship.offStationUntil)}.`);
    }
  }
  return true;
}

// ---------------------------------------------------------------- the clock
function voidLifts(g, ship, why) {
  let n = 0;
  for (const l of g.lifts) if (l.shipId === ship.id && l.status === 'planned' && l.rev !== ship.rev) { cancelLift(g, l.id, why); l.status = 'void'; n++; }
  return n;
}

function runScript(g, upto) {
  while (g.script.length && g.script[0].t <= upto) {
    const e = g.script.shift();
    g.t = Math.max(g.t, e.t);
    if (e.kind === 'perturb') {
      for (const ship of g.ships) {
        if (ship.status !== 'holding' || !e.orbits.includes(ship.orbitId)) continue;
        const now = { incDeg: ship.orbit.incDeg, altKm: ship.orbit.altKm };
        if (!ship.home) ship.home = { ...ship.orbit };
        const st = stateFor(ship, g.t);
        ship.orbit = { incDeg: now.incDeg, altKm: Math.max(300, now.altKm + e.dAlt), raanDeg: st.raanDeg + e.dRaan,
          argLatDeg: (st.argLatDeg + e.dArgLat) % 360, epochMin: g.t };
        ship.rev++; ship.shifted = true;
        const n = voidLifts(g, ship, 'Interloper moved the ship: window lost');
        const detail = `node ${e.dRaan >= 0 ? '+' : ''}${e.dRaan.toFixed(1)}°, height ${e.dAlt >= 0 ? '+' : ''}${e.dAlt} km`;
        log(g, 'alert', `Interloper: ${ship.name} pushed off station (${detail}; scripted, not computed). ${n} planned lift${n === 1 ? '' : 's'} lost ${n === 1 ? 'its' : 'their'} window.`);
        addCard(g, 'shipmove', { ship: ship.name, detail }, { shipId: ship.id });
      }
    } else if (e.kind === 'closure') {
      const s = siteOf(g, e.site);
      if (!s.lost) {
        s.closedUntil = Math.max(s.closedUntil, g.t + e.days * MIN_PER_DAY); s.closeCause = e.cause;
        for (const l of g.lifts) if (l.siteId === s.id && l.status === 'planned' && l.window.open < s.closedUntil) cancelLift(g, l.id, `${s.place} closed (${e.cause})`);
        log(g, 'warn', `${s.place} closed by ${e.cause} until ${fmtDateTime(s.closedUntil)}.`);
      }
    } else if (e.kind === 'siteLost') {
      const s = siteOf(g, e.site);
      s.lost = true; s.closeCause = 'lost';
      for (const l of g.lifts) if (l.siteId === s.id && l.status === 'planned') cancelLift(g, l.id, `${s.place} lost`);
      const stuck = g.craft.filter(c => c.siteId === s.id && (c.status === 'ready' || c.status === 'turnround'));
      for (const c of stuck) { c.status = 'lost'; c.lostWhy = `Lost with ${s.place}`; }
      log(g, 'alert', `${s.place} is lost (seismic event, scripted).${stuck.length ? ' Lost on the ground: ' + stuck.map(c => c.id).join(', ') + '.' : ''}`);
    } else if (e.kind === 'card' && e.card === 'draft') {
      addCard(g, 'draft', {});
    } else if (e.kind === 'card' && e.card === 'overload') {
      const l = g.lifts.find(x => x.status === 'planned' && craftOf(g, x.craftId).cls === 'bulwark' && x.window.launch > g.t + 120);
      if (l) addCard(g, 'overload', { site: siteOf(g, l.siteId).place, craft: l.craftId, extra: 60 }, { liftId: l.id });
    } else if (e.kind === 'end') {
      g.script.unshift(e); return 'end';
    }
  }
  return null;
}

let stateFor = (ship) => ({ raanDeg: ship.orbit.raanDeg, argLatDeg: ship.orbit.argLatDeg });

function advanceLifts(g, provider) {
  const t = g.t;
  for (const l of g.lifts) {
    const c = craftOf(g, l.craftId), ship = shipOf(g, l.shipId), site = siteOf(g, l.siteId);
    if (l.status === 'planned' && t >= l.window.launch) {
      let why = null;
      if (c.status === 'lost') why = `${c.id} lost`;
      else if (c.status !== 'ready') why = `${c.id} not ready`;
      else if (!siteOpenAt(site, t)) why = `${site.place} closed`;
      else if (ship.status !== 'holding') why = `${ship.name} has left`;
      else if (l.rev !== ship.rev) why = 'Window lost';
      if (why) { cancelLift(g, l.id, why); log(g, 'warn', `${l.id} scrubbed: ${why}.`); continue; }
      const room = Math.max(0, ship.berths - ship.aboard - reservedBerths(g, ship) + l.seats);
      l.pax = loadPlan(Math.min(l.seats, room), l.policy, g.pools);
      for (const k of ['A', 'B', 'C']) g.pools[k] -= l.pax[k];
      const n = l.pax.A + l.pax.B + l.pax.C;
      site.exposure += n * EXPOSURE_PER_PAX; site.lifted += n;
      c.status = 'flying'; c.flights++;
      l.status = 'ascending';
      let p = craftClass(c).lossPerFlight * l.risk;
      if (g.escortRisk && ship.orbitId === 'orbit-escort') p = Math.max(p, 0.04);
      if (chance(g, p)) { l.status = 'lost'; l.lostAt = t + draw(g) * (l.window.arrive - t); }
      log(g, 'info', `${l.id}: ${c.id} lifted from ${site.place} with ${n} for ${ship.name}.`);
    }
    if (l.status === 'lost' && l.lostAt != null && t >= l.lostAt) {
      const n = l.pax.A + l.pax.B + l.pax.C;
      g.lostPax += n; c.status = 'lost'; c.lostWhy = `Lost on ${l.id}`; c.liftId = null; l.lostAt = null;
      log(g, 'alert', `${l.id}: contact lost with ${c.id}. ${n} aboard.`);
    }
    if (l.status === 'ascending' && t >= l.window.insert) l.status = 'phasing';
    if (l.status === 'phasing' && t >= l.window.arrive) {
      if (ship.status !== 'holding') { l.status = 'returning'; l.note = `${ship.name} had left`; }
      else {
        const n = l.pax.A + l.pax.B + l.pax.C;
        ship.aboard += n; for (const k of ['A', 'B', 'C']) g.saved[k] += l.pax[k];
        l.status = 'docked'; l.undock = t + unloadMin(n);
      }
    }
    if (l.status === 'docked' && t >= l.undock) {
      let dest = siteOpenAt(site, t) ? site : nearestOpen(g, site);
      if (!dest) { l.status = 'done'; c.status = 'lost'; c.lostWhy = 'No site left to land'; c.liftId = null; continue; }
      const land = provider.landing({ site: dest, orbit: ship.orbit, from: t });
      l.touchdown = land.touchdown; l.landSite = dest.id; l.status = 'returning';
    }
    if (l.status === 'returning' && l.touchdown != null && t >= l.touchdown) {
      l.status = 'done'; c.liftId = null;
      if (c.requisition) { c.status = 'lost'; c.lostWhy = 'Requisitioned by the navy'; continue; }
      c.siteId = l.landSite; c.status = 'turnround'; c.readyAt = t + craftClass(c).turnroundMin;
      if (l.landSite !== l.siteId) log(g, 'info', `${c.id} diverted to ${siteOf(g, l.landSite).place}.`);
    }
  }
  for (const c of g.craft) {
    if ((c.status === 'turnround' || c.status === 'ferry') && t >= c.readyAt) {
      if (c.status === 'ferry') { c.siteId = c.ferryTo; c.ferryTo = null; }
      c.status = 'ready';
    }
  }
}

function nearestOpen(g, from) {
  const d2r = Math.PI / 180;
  const dist = s => Math.acos(Math.min(1, Math.sin(from.lat * d2r) * Math.sin(s.lat * d2r) + Math.cos(from.lat * d2r) * Math.cos(s.lat * d2r) * Math.cos((s.lon - from.lon) * d2r)));
  return g.sites.filter(s => siteOpenAt(s, g.t)).sort((a, b) => dist(a) - dist(b))[0] || null;
}

function dailyWork(g, dt) {
  for (const s of g.sites) {
    s.exposure = Math.max(0, s.exposure - EXPOSURE_DECAY * dt / MIN_PER_DAY);
    if (s.lost) continue;
    if (s.exposure >= EXPOSURE_OVERRUN) {
      s.closedUntil = Math.max(s.closedUntil, g.t + 8 * MIN_PER_DAY); s.closeCause = 'overrun'; s.exposure = 30; s.warned = false;
      for (const l of g.lifts) if (l.siteId === s.id && l.status === 'planned' && l.window.open < s.closedUntil) cancelLift(g, l.id, `${s.place} overrun`);
      log(g, 'alert', `${s.place} overrun: the secret is out. Closed for 8 days.`);
    } else if (s.exposure >= EXPOSURE_WARN && !s.warned) {
      s.warned = true; addCard(g, 'rumour', { site: s.place }, { siteId: s.id });
    } else if (s.exposure < EXPOSURE_WARN - 20) s.warned = false;
  }
  for (const ship of g.ships) {
    if (ship.status === 'holding' && g.t >= ship.lastSafe) {
      ship.status = 'departed';
      for (const l of g.lifts) if (l.shipId === ship.id && l.status === 'planned') { cancelLift(g, l.id, `${ship.name} has left`); }
      log(g, 'ok', `${ship.name} has left Earth orbit with ${ship.aboard.toLocaleString('en-GB')} aboard.`);
    }
  }
}

/** Advance the clock by up to `minutes`. Stops early when a card needs an answer or the game ends. */
export function step(g, provider, minutes) {
  if (g.ended) return { stopped: 'end' };
  stateFor = (ship, t) => provider.state(ship.orbit, t);
  if (pendingCard(g)) return { stopped: 'card' };
  const target = Math.min(GAME_END, g.t + minutes);
  while (g.t < target) {
    const dt = Math.min(STEP_MAX, target - g.t);
    const t1 = g.t + dt;
    const r = runScript(g, t1);
    g.t = t1;
    if (r === 'end' || g.t >= GAME_END) return finish(g);
    advanceLifts(g, provider);
    dailyWork(g, dt);
    standingOrders(g, provider);
    if (pendingCard(g)) return { stopped: 'card' };
  }
  if (g.t >= GAME_END) return finish(g);
  return { stopped: null };
}

function finish(g) {
  if (g.ended) return { stopped: 'end' };
  g.t = GAME_END; g.ended = true;
  for (const ship of g.ships) if (ship.status === 'holding') { ship.status = 'departed'; log(g, 'ok', `${ship.name} leaves as the Cataclysm comes, ${ship.aboard.toLocaleString('en-GB')} aboard.`); }
  for (const l of g.lifts) if (['ascending', 'phasing'].includes(l.status)) { g.stranded += l.pax.A + l.pax.B + l.pax.C; l.status = 'lost'; l.note = 'Caught by the Cataclysm'; }
  log(g, 'alert', 'The Second Great Cataclysm. Lift operations end.');
  return { stopped: 'end' };
}

export function summary(g) {
  const out = listOutcome(g.saved);
  const berths = g.ships.reduce((n, s) => n + s.berths, 0);
  const left = g.pools.A + g.pools.B + g.pools.C;
  return {
    t: g.t, date: fmtDateTime(g.t), daysLeft: Math.max(0, (GAME_END - g.t) / MIN_PER_DAY),
    saved: out.saved, skills: out.skills, dependantsLeftBehind: out.dependantsLeftBehind, ballot: out.ballot,
    berths, aboard: g.ships.reduce((n, s) => n + s.aboard, 0), namesLeft: left,
    lostPax: g.lostPax, stranded: g.stranded,
    craftActive: g.craft.filter(c => c.status !== 'lost').length, craftLost: g.craft.filter(c => c.status === 'lost').length,
    sitesOpen: g.sites.filter(s => siteOpenAt(s, g.t)).length, sitesLost: g.sites.filter(s => s.lost).length,
    flown: g.lifts.filter(l => ['docked', 'returning', 'done'].includes(l.status)).length,
    planned: g.lifts.filter(l => l.status === 'planned').length,
    ended: g.ended,
  };
}
export { siteOpenAt };
