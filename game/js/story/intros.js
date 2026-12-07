// The act-intro cinematics: a short story-so-far film before each act's first mission, and replayable
// from the Cinematics menu. The clips are bundled locally under media/intros/ (the game never reaches
// outside its own folder). If a clip is missing or will not play, the same card shows the act's title
// and a line of narration instead, so a lost video never blocks the mission.
export const INTROS = [
  { id: 'a1-first-command', act: 1, flag: 'intro1', key: 'act1-interloper',
    title: 'The Interloper', years: '2089 – 2090',
    line: 'Nine billion people, and a sky they think they understand. Out past the Moon, something has mass and no light. In eight years the Earth will be gone — and today it is your first command.' },
  { id: 'a2-stake-the-yard', act: 2, flag: 'intro2', key: 'act2-freeze',
    title: 'The Freeze', years: '2091 – 2094',
    line: 'The Interloper dragged the Moon onto a new path, and the ice is coming down from both poles. The UNJSC reads every captain the Noah Protocol: sealed lists, drop-ships, seats for the few. Now the fleet must build arks.' },
  { id: 'a3-first-lift', act: 3, flag: 'intro3', key: 'act3-lifts',
    title: 'The Lifts', years: '2095 – 2097',
    line: 'Four winters of ice, and whole coastlines gone dark. Those left off the lists climb from the ice in ships built of scrap. The Apex War has begun, and the lifts begin with it — eight hundred people at a time.' },
  { id: 'f-the-tenth-of-august', act: 4, flag: 'intro4', key: 'finale-departure',
    title: 'Departure', years: '10 August 2097',
    line: 'For two years the Windward stood over the lift corridors. The last drop-ships have climbed; nothing on the ground can reach orbit now. The tenth of August, 2097 — the fleet burns at noon, and leaves with whoever is aboard.' },
];

/** The intro for a mission id, or null. Only the first mission of each act has one. */
export const introFor = id => INTROS.find(i => i.id === id) || null;
