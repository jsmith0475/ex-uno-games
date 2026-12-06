// The Noah Protocol: "What's New", the list of what each update added. Pure, no DOM (desk/ui/desk-app.js draws it).
//
// The game opens on it when something has been added since this browser last saw the list (and on a first visit,
// as an introduction to what this preview holds), then goes to the title menu. The title menu's What's New entry
// opens the whole list at any time. Address switches: ?whatsnew=1 always shows it, ?whatsnew=0 never does.
//
// ADDING AN ENTRY (every change a player will notice should add one): put a new object at the TOP of WN_RELEASES.
//   id     a short name never used before. Never change or reuse one: the browser remembers the newest id it showed.
//   date   'YYYY-MM-DD', the day it reaches main. Newest first: a date may not be later than the one above it.
//   title  a few words, no full stop.
//   text   one or two plain sentences saying what the player will notice. [label](https://...) is a link.
//          No other markup and no long dashes (tests/unit/desk_whatsnew.test.js checks all of this).
//
//   WN_RELEASES              the entries, newest first
//   wnUnseen(seenId, list)   entries newer than the one with that id (all of them when the id is unknown or missing)
//   wnGroupByDay(list)       [{ date, label, entries }] in the order given
//   wnDayLabel('2026-12-05') '5 December 2026'
//   wnParts(text)            [string | { label, href }] for drawing text with its links

export const WN_KEY = 'noah-protocol:whatsnew:v1';

export const WN_RELEASES = [
  { id: 'fly-the-lifts', date: '2026-12-06', title: 'Fly the lifts yourself',
    text: 'The game is now built around real space flight. You pilot the Kourou lifter in 3D: launch, reach orbit, chase the fleet ship and dock, with people aboard. Start with the last 120 metres. A guidance button will fly any step for you, and a phone gets on-screen controls. The review desk is still here, one tap away.' },
  { id: 'demo-tour', date: '2026-12-06', title: 'A demo tour',
    text: 'New on the title menu: Demo tour. The desk plays itself for about a minute, from the first case to an ending, so you can see what the game is before you start. Nothing is saved while it runs.' },
  { id: 'steady-desk', date: '2026-12-06', title: 'A steadier desk, and a tidier phone screen',
    text: 'The open case no longer flickers while the clock runs, and a slow tap always lands. The phone header reads cleanly, a phone held sideways works, and New run asks before it replaces a run in progress. A desk left unanswered now gets the ending it earned.' },
  { id: 'title-menu', date: '2026-12-06', title: 'A title menu, and this list',
    text: 'The game now opens on a menu: continue a run, start one, take the practice run, read how to play and the world of Ex Uno, or see your past runs. The Menu button in the header holds the clock and takes you back to it.' },
  { id: 'web-link', date: '2026-12-06', title: 'Play from a link',
    text: 'The review desk now runs at a web address, on a computer or a phone, with nothing to install. Your run is saved on the browser you play in.' },
  { id: 'sound-endings', date: '2026-12-06', title: 'Sound, endings and past runs',
    text: 'The desk has quiet synthesised sound: stamps, the lifts, the alarms. A run now ends with an epilogue that fits how it went, and finished runs are kept as Past runs, each with a Replay that starts its seed again.' },
  { id: 'flying-moment', date: '2026-12-06', title: 'Fly the last approach yourself',
    text: 'Now and then a lift reaches its fleet ship in trouble, and you may take the controls for the final approach. Dock it well and the lifter saves fuel for a seat on its next flight. Miss, and guidance takes over, or the lift is lost.' },
  { id: 'deeper-cases', date: '2026-12-05', title: 'Choices that come back',
    text: 'Ten more kinds of case, and twenty of your decisions now return later in the run: the man you turned away, the bribe you took, the family you split. Launch windows now come from n-body orbits, so every seat is computed.' },
  { id: 'practice-run', date: '2026-12-05', title: 'A five-minute practice run',
    text: 'New to the desk? The practice run walks you through a few cases with the clock held: approving, checking a record, a household, exposure and the lifts. Nothing in it is saved.' },
  { id: 'review-desk', date: '2026-12-05', title: 'The review desk opens',
    text: 'The first playable Noah Protocol: you are the review officer at Kourou from 2 January 2097, deciding who joins the line for a seat before the Second Great Cataclysm on 10 August.' },
];

const WN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function wnDayLabel(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  return m ? `${Number(m[3])} ${WN_MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(date);
}

export function wnUnseen(seenId, list = WN_RELEASES) {
  const i = list.findIndex(e => e.id === seenId);
  return i < 0 ? list.slice() : list.slice(0, i);
}

export function wnGroupByDay(list = WN_RELEASES) {
  const out = [];
  for (const e of list) {
    let g = out[out.length - 1];
    if (!g || g.date !== e.date) out.push(g = { date: e.date, label: wnDayLabel(e.date), entries: [] });
    g.entries.push(e);
  }
  return out;
}

export function wnParts(text) {
  const out = [];
  const re = /\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push({ label: m[1], href: m[2] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
