// The Noah Protocol (unofficial fan game): every word the Lift Operations console shows that the kit theme does not
// cover. Kept in one place so the fiction labels are easy to audit. Kit words (map buttons) come from t().
import { VESSEL_FICTION_NOTE } from '../core/vessels.js';
import { EVENT_FICTION_NOTE } from '../core/events.js';
import { PLACES_FICTION_NOTE } from '../../../world/places.js';

export const NP_WORDS = {
  classbar: 'CONFIDENTIAL // EX-NP // UN JOINT SPACE COMMAND // FAN-MADE DEMO, NOT AN OFFICIAL EX UNO RELEASE',
  title: 'NOAH PROTOCOL // LIFT OPERATIONS',
  command: 'UN Joint Space Command // Noah Protocol directorate',
  utc: 'UTC',
  toCataclysm: 'To Cataclysm',
  days: 'd',
  warp: 'Clock',
  warps: ['Hold', '1 h/s', '6 h/s', '1 day/s'],
  saved: 'Saved / berths',
  namesLeft: 'Names left',
  craftActive: 'Drop-ships',
  sitesOpen: 'Sites open',
  help: 'Keys',
  // panels
  craftHead: 'Drop-ships',
  allStanding: 'All on standing orders',
  standing: 'Standing',
  standingOn: 'Standing orders on',
  standingOff: 'Standing orders off',
  ferry: 'Ferry to',
  ferryGo: 'Ferry',
  mapHead: 'Orbital track',
  planHead: 'Lift plan',
  planCraft: 'Drop-ship',
  planShip: 'Fleet ship',
  planOrder: 'Loading order',
  planWindows: 'Windows, next 3 days',
  commit: 'Commit lift',
  noWindows: 'No windows in the next 3 days.',
  manifestHead: 'Lift manifest',
  manifestEmpty: 'No lifts yet. Plan one, or put drop-ships on standing orders.',
  cancel: 'Cancel',
  replan: 'Re-plan',
  logHead: 'Operations log',
  listsHead: 'Selection lists',
  defaultOrder: 'Default loading order',
  fleetHead: 'Fleet ships',
  // card / end / start
  cardHeld: 'Clock held for a decision',
  endHead: 'Lift operations closed',
  newGame: 'New game',
  cont: 'Continue',
  startHead: 'Noah Protocol // Lift operations',
  startText: 'Seven months before the Second Great Cataclysm. Your command runs the drop-ships that lift the selection ' +
    'lists from nine lift sites to the fleet of the Human Remnant in Earth orbit. Plan each lift for a window when a ' +
    'site passes under a ship\'s orbit, or leave craft on standing orders. Ships leave on their last safe day.',
  tabs: { plan: 'Plan', map: 'Map', ships: 'Ships', manifest: 'Manifest', log: 'Log' },
  keysHead: 'Key index',
  close: 'Close',
};

export const NP_STATUS = {
  ready: ['Ready', 'ok'], turnround: ['Turn-round', 'warn'], flying: ['Flying', 'info'], ferry: ['Ferrying', 'info'], lost: ['Lost', 'alert'],
};
export const NP_LIFT_STATUS = {
  planned: ['Planned', 'info'], ascending: ['Ascending', 'info'], phasing: ['Phasing', 'info'], docked: ['Docked', 'ok'],
  returning: ['Returning', 'ok'], done: ['Complete', 'ok'], scrubbed: ['Scrubbed', 'warn'], void: ['Void', 'alert'], lost: ['Lost', 'alert'],
};
export const NP_PASS = { ascending: 'Asc pass', descending: 'Desc pass', 'plane-change': 'Plane change' };

// One line, always on screen. The long form sits in the start briefing and the key index.
export const NP_FICTION_SHORT = 'Demo: launch windows are a stub (two-body + J2, no Interloper); craft, ships, lists, sites and ' +
  'events are demo defaults, not Ex Uno canon; the GEM drive is fiction.';
export const NP_FICTION_LONG = [VESSEL_FICTION_NOTE, PLACES_FICTION_NOTE, EVENT_FICTION_NOTE,
  'Selection lists and loading orders are demo defaults; ex-uno.com says nothing of their make-up.'];

export const NP_KEYS = [
  ['Space', 'Hold or resume the clock'], ['1 – 4', 'Clock: hold, 1 h/s, 6 h/s, 1 day/s'], ['P', 'Go to the lift plan'],
  ['N', 'Next allowed window'], ['Enter', 'Commit the lift (in the plan)'], ['↑ ↓  Home End', 'Move in a list'],
  ['O', 'Standing orders on or off for the drop-ship'], ['X', 'Cancel the planned lift picked in the manifest'],
  ['M', 'Go to the map; then [ ] steps sites, arrows turn'], ['Mouse back / forward', 'Previous / next drop-ship'],
  ['Thumb wheel', 'Steps drop-ships over the list'], ['?', 'This key index'], ['Esc', 'Close a dialog'],
];
