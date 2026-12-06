// The campaign: the order of the story, what the game remembers between missions (choices, people saved, the
// ship), and saving it in the browser. No drawing here, so it can be tested without a screen.
import { ACT1 } from './act1.js';
import { ACT2 } from './act2.js';
import { ACT3 } from './act3.js';
import { FINALE } from './finale.js';

export const ACTS = [
  { n: 1, title: 'The Interloper', years: '2089 to 2090', line: 'A dark world passes inside the Moon\'s orbit, and nothing is the same after.' },
  { n: 2, title: 'The Freeze', years: '2091 to 2094', line: 'The ice comes down. Behind the Moon, the Ark Yard takes shape.' },
  { n: 3, title: 'The Lifts', years: '2095 to 2097', line: 'The lifts begin, and the Apex War with them. Whoever can be lifted is lifted; whoever is left behind does not forgive it.' },
  { n: 4, title: 'Departure', years: '10 August 2097', line: 'The Second Great Cataclysm takes the Earth. The fleet leaves with whoever is aboard.' },
];
export const MISSIONS = [...ACT1, ...ACT2, ...ACT3, ...FINALE];
export const DEPARTURE = '2097-08-10';
export const SAVE_KEY = 'exuno-noah.campaign.v1';

export function newCampaign() { return { v: 1, at: 0, ship: 'RSN Windward', flags: {}, saved: 0, lost: 0, done: {}, log: [] }; }

/** What a mission is told about the story so far. */
export function storyFor(c) { return { ...c.flags, ship: c.ship, saved: c.saved, lost: c.lost }; }

/** Record a finished mission. Returns the campaign (changed in place). Replays never count twice. */
export function record(c, sc, result, debrief) {
  const first = !c.done[sc.id];
  const prev = c.done[sc.id] || { saved: 0, lost: 0 };
  const saved = result.saved || 0, lost = result.lost || 0;
  // a replay replaces the earlier result for this mission
  c.saved += saved - prev.saved; c.lost += lost - prev.lost;
  Object.assign(c.flags, result.out || {}, result.set || {});
  c.done[sc.id] = { success: !!result.success, saved, lost, title: debrief.title, text: debrief.text, lines: result.lines || [] };
  if (first) c.log.push(sc.id);
  const i = MISSIONS.findIndex(x => x.id === sc.id);
  if (i === c.at) c.at = i + 1;
  return c;
}
/** What is said on the command deck before a mission. It can depend on what the captain did before. */
export function introOf(sc, story = {}) { return (typeof sc.intro === 'function' ? sc.intro(story) : sc.intro) || []; }
export function nextMission(c) { return MISSIONS[c.at] || null; }
export function daysLeft(dateStr) { return Math.round((Date.parse(DEPARTURE + 'T00:00:00Z') - Date.parse(dateStr.slice(0, 10) + 'T00:00:00Z')) / 86400000); }

export function load(storage) {
  try { const c = JSON.parse(storage.getItem(SAVE_KEY) || 'null'); if (c && c.v === 1 && typeof c.at === 'number') { const m = { ...newCampaign(), ...c }; if (typeof m.ship === 'string') m.ship = m.ship.replace(/^HRV\b/, 'RSN'); return m; } } catch { /* a damaged save starts again */ }
  return null;
}
export function save(storage, c) { try { storage.setItem(SAVE_KEY, JSON.stringify(c)); } catch { /* private mode: play on without saving */ } }

// ------------------------------------------------------------------------------------------ kept stories
// Besides the story in progress, a player can keep up to five copies of a story and bring one back later.
export const KEPT_KEY = 'exuno-noah.kept.v1', KEPT_MAX = 5;
export function kept(storage) {
  try { const a = JSON.parse(storage.getItem(KEPT_KEY) || '[]'); return Array.isArray(a) ? a.filter(k => k && k.camp && k.camp.v === 1) : []; } catch { return []; }
}
function putKept(storage, a) { try { storage.setItem(KEPT_KEY, JSON.stringify(a)); return true; } catch { return false; } }
/** Keep a copy of campaign `c`. The newest is first; the oldest falls off after KEPT_MAX. */
export function keep(storage, c, when = new Date().toISOString()) {
  const a = kept(storage);
  a.unshift({ when, name: `${c.log.length} of ${MISSIONS.length} missions, ${c.saved.toLocaleString('en-US')} aboard`, camp: JSON.parse(JSON.stringify(c)) });
  putKept(storage, a.slice(0, KEPT_MAX));
  return kept(storage);
}
/** Bring kept story `i` back as the story in progress. Returns it, or null. */
export function recall(storage, i) {
  const k = kept(storage)[i]; if (!k) return null;
  const c = { ...newCampaign(), ...JSON.parse(JSON.stringify(k.camp)) };
  save(storage, c); return c;
}
export function dropKept(storage, i) { const a = kept(storage); a.splice(i, 1); putKept(storage, a); return a; }
