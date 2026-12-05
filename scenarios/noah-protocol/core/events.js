// The Noah Protocol: what happens to the player. ALL EVENTS ARE SCRIPTED DEMO EVENTS (status 'default'), with dates
// and sizes drawn from the game's seed. In particular the Interloper's pull on the fleet is NOT computed while the
// stub provider is in use: a "perturbation" moves a ship to a new orbit by a stated, invented amount, and the
// screen says so. When the n-body engine and the rogue body land, those moves come from the physics instead.
//
//   makeScript(game)          -> [{ t, kind, ... }] the dated events for this seed (pure apart from game.rng)
//   CARD_KINDS                 the choices the player is asked to make; applyChoice(game, card, optionId)
import { int, draw, chance } from './random.js';
import { isoToMin, MIN_PER_DAY, GAME_END } from './time.js';

export const EVENT_FICTION_NOTE =
  'Scripted demo events. Closures, losses and the Interloper\'s moves are invented and seeded; they are not computed ' +
  'from physics yet and are not Ex Uno canon.';

const DAY = MIN_PER_DAY;

export function makeScript(game) {
  const ev = [];
  // The Interloper: orbit shifts. Holding Low first (it feels the pull last in reality, so this is a game choice
  // for pace while the physics is stubbed; flagged on screen).
  const shifts = [[38, ['orbit-holding-low']], [92, ['orbit-marshal']], [140, ['orbit-holding-low', 'orbit-escort']], [184, ['orbit-marshal', 'orbit-holding-low']]];
  for (const [day, orbits] of shifts) {
    ev.push({ t: (day + draw(game)) * DAY, kind: 'perturb', orbits,
      dRaan: (draw(game) - 0.5) * 16, dAlt: Math.round((draw(game) - 0.3) * 80), dArgLat: draw(game) * 360 });
  }
  // Weather and unrest: short closures.
  for (let d = 6; d < 218; d += int(game, 6, 13)) ev.push({ t: (d + draw(game)) * DAY, kind: 'closure', site: null, days: int(game, 1, 3), cause: draw(game) < 0.6 ? 'weather' : 'storm surge' });
  // One site lost for good.
  ev.push({ t: (int(game, 105, 135) + draw(game)) * DAY, kind: 'siteLost', site: null });
  // The Apex War draft (the war is canon, 2095-2097; this demand is ours).
  ev.push({ t: isoToMin('2097-03-02T08:00:00Z'), kind: 'card', card: 'draft' });
  // Overload offers.
  for (let d = 20; d < 210; d += int(game, 22, 34)) ev.push({ t: (d + draw(game)) * DAY, kind: 'card', card: 'overload' });
  ev.push({ t: GAME_END, kind: 'end' });
  return ev.sort((a, b) => a.t - b.t);
}

export const CARD_KINDS = {
  draft: {
    title: 'Apex War // Navy requisition',
    text: 'The Royal Space Navy asks for two Lark lifters for the war. Refuse, and the navy pulls its escorts off the Escort Track: lifts to ships there are lost more often.',
    options: [
      { id: 'comply', label: 'Hand over two Larks', effect: 'Two Lark lifters leave your command.' },
      { id: 'refuse', label: 'Refuse', effect: 'Loss risk on Escort Track lifts rises from about 1 in 200 to 1 in 25.' },
    ],
  },
  overload: {
    title: 'Overload request // {site}',
    text: '{craft} is planned out of {site}. The crew chief can fit {extra} more by stripping reserve stores and margin.',
    options: [
      { id: 'accept', label: 'Fit {extra} more', effect: 'This lift carries more; its loss risk is tripled.' },
      { id: 'decline', label: 'Fly as rated', effect: 'Nothing changes.' },
    ],
  },
  rumour: {
    title: 'Exposure warning // {site}',
    text: 'Word of the lifts is spreading near {site}. If it keeps rising the site will be overrun and closed.',
    options: [
      { id: 'standdown', label: 'Stand down 3 days', effect: 'No lifts from {site} for 3 days; planned ones are cancelled. Exposure falls.' },
      { id: 'continue', label: 'Keep lifting', effect: 'Lifts go on. Exposure keeps rising.' },
    ],
  },
  shipmove: {
    title: 'Interloper // {ship} pushed off station',
    text: '{ship} has been moved to a new orbit ({detail}). Its captain can burn back to the old station, but the ship cannot take lifts for 4 days while it does.',
    options: [
      { id: 'stay', label: 'Stay in the new orbit', effect: 'Windows to {ship} change now; re-plan its lifts.' },
      { id: 'return', label: 'Burn back to station', effect: '{ship} takes no lifts for 4 days, then its old windows return.' },
    ],
  },
};

export function cardText(card, s) {
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (card.vars && card.vars[k] != null ? card.vars[k] : m));
}

export function chanceOf(game, p) { return chance(game, p); }
