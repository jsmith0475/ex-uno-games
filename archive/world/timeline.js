// World timeline for The Noah Protocol (Ex Uno universe, (c) Jon Hill / ex-uno.com, all rights reserved).
// Names, years and dates are facts taken from ex-uno.com; every summary line is our own wording.
// status: 'canon' = stated on the source page; 'unconfirmed' = from an earlier study, not found on the site
// when re-checked; 'default' = invented for this demo and replaceable by Jon Hill.

const TIMELINE_SITE = 'https://www.ex-uno.com';

export const WORLD_END_DATE = '2097-08-10';

export const WORLD_TIMELINE = [
  {
    id: 'outer-space-treaty-abolished', year: 2023, date: null,
    name: 'Outer Space Treaty abolished; GEM technology emerges',
    summary: 'The old rules for space lapse and nation states begin settling the home system.',
    status: 'canon', source: TIMELINE_SITE + '/eu-lore-glossary---colonisation',
  },
  {
    id: 'space-forces-founded', year: 2026, date: null,
    name: 'Nations begin building dedicated space forces',
    summary: 'Militaries step off the planet; the space navies are born.',
    status: 'canon', source: TIMELINE_SITE + '/eu-lore-glossary---space-navies',
  },
  {
    id: 'age-of-cataclysms', year: 2089, endYear: 2097, date: null,
    name: 'The Age of Cataclysms begins',
    summary: 'Nine years of disasters, astronomical and geological, fall on System 1 and hardest on Earth.',
    status: 'canon', source: TIMELINE_SITE + '/eu-lore-glossary---the-age-of-cataclysms',
  },
  {
    id: 'phobos-incident', year: 2089, date: null,
    name: 'Phobos Incident',
    summary: 'An early shock of the cataclysm years, centred on the Martian moon.',
    status: 'unconfirmed', source: null,
    note: 'Carried over from an earlier study. Not named on any glossary page re-checked (Age of Cataclysms, Wars of the First Space Age). Needs confirmation from Jon Hill.',
  },
  {
    id: 'noah-protocol-lists', year: 2089, date: null,
    name: 'Noah Protocol candidate lists drawn up',
    summary: 'UNJSC quietly begins choosing who will be lifted off a dying world.',
    status: 'default', source: null,
    note: 'Site says the lists were drawn up before the Advent of Utu but gives no year; 2089 is our placement.',
  },
  {
    id: 'interloper-intervention', year: 2090, date: null,
    name: "Interloper's Intervention",
    summary: 'A rogue planet from nowhere enters the system and the sky stops behaving.',
    status: 'unconfirmed', source: TIMELINE_SITE + '/eu-lore-glossary---the-age-of-cataclysms',
    note: 'Event and its order (2nd in the Age of Cataclysms) are canon; the year 2090 is from an earlier study and is not stated on the page.',
  },
  {
    id: 'advent-of-utu', year: 2090, date: null,
    name: 'Advent of Utu',
    summary: 'A new star is born in the twenty-first century and is given the name of an old sun god.',
    status: 'unconfirmed', source: TIMELINE_SITE + '/eu-lore-glossary---utu',
    note: 'Event and its order (3rd in the Age of Cataclysms) are canon; the year 2090 is from an earlier study and is not stated on the page.',
  },
  {
    id: 'great-freeze', year: 2092, date: null,
    name: 'The Great Freeze',
    summary: 'Cold settles over Earth and every supply line becomes a survival problem.',
    status: 'unconfirmed', source: TIMELINE_SITE + '/eu-lore-glossary---the-age-of-cataclysms',
    note: 'Event and its order (5th in the Age of Cataclysms) are canon; the year 2092 is from an earlier study and is not stated on the page.',
  },
  {
    id: 'apex-war', year: 2095, endYear: 2097, date: null,
    name: 'The Apex War',
    summary: 'The first war between worlds; the Draft pulls every nation into one mobilisation.',
    status: 'canon', source: TIMELINE_SITE + '/eu-lore-glossary--wars-of-the-first-space-age',
    note: 'Begins 2095 (canon). The site says it ended with the 2GC in 2097 or, on another view, with Schrodinger\'s Gambit in 2099; this demo stops at 2097.',
  },
  {
    id: 'second-great-cataclysm', year: 2097, date: '2097-08-10',
    name: 'The Second Great Cataclysm (2GC)',
    summary: 'Earth is lost. Whoever has not left by now does not leave.',
    status: 'canon', source: TIMELINE_SITE + '/eu-lore-glossary---2gc',
  },
];

/** Events whose start year falls in [fromYear, toYear] (inclusive), in timeline order. */
export function timelineBetween(fromYear, toYear) {
  const lo = Math.min(fromYear, toYear), hi = Math.max(fromYear, toYear);
  return WORLD_TIMELINE.filter((e) => e.year >= lo && e.year <= hi);
}
