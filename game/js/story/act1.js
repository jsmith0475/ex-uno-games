// Act 1, "The Interloper" (2089 to 2090). Six missions: a new captain, a dark thing found beyond the Moon, the day
// it passes, and the order that follows. Names, dates and numbers are placeholders invented for this fan game.
import { reach, launch, land, scan, grab, dock, orbit, wait, choice, storm, destroy, later } from '../sim/mission.js';
import { XO, TAC, DECK, SCI, DIR, VARGA } from './cast.js';
import { dist } from '../physics/vec.js';

const rows = (head, right, list) => ({ head, right, rows: list });
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

export const ACT1 = [
  // ------------------------------------------------------------------------------------------------ 1
  {
    id: 'a1-first-command', act: 1, n: 1, title: 'First Command', date: '2089-04-02T09:10:00',
    place: { lat: 12, lon: -38, alt: 420e3, heading: 62 },
    station: { name: 'Meridian Yard', spec: 'station' }, start: { behind: 4200 },
    where: 'Low Earth orbit, 420 km · 2 April 2089',
    intro: [
      [XO, 'Captain on deck. Commander Okafor, your first officer. I served nine years under Captain Brandt. She retired on Tuesday; you are what the fleet sent us.'],
      [XO, 'I will be honest with you because the ship deserves it. The crew does not know you yet. Fly her well today and that will be enough.'],
      [DECK, 'Lindqvist, hangar deck. Three Kites fuelled, two tugs, and one coffee machine that predates the war. Do not break any of them, Captain.'],
    ],
    brief: ['Take RSN Windward out of Meridian Yard for her first flight under your command.', 'Bring her to the range buoy, fly an interceptor against three practice drones, and raise the orbit.',
      'Everything you do today you will do again when it counts.'],
    setup(m) {
      m.buoy = m.spawn('buoy', { name: 'Range buoy', noHit: true }, m.at(m.station, { along: 26e3 }));
    },
    steps: m => [
      reach('Bring the Windward to the range buoy', () => m.buoy, { standoff: 1500 }),
      launch('Launch in an interceptor (L)'),
      destroy('Shoot the three practice drones', () => [0, 1, 2].map(i => m.spawn('debris', { name: 'Drone ' + (i + 1), team: 'hazard', size: 0.8, hull: 12, dmg: 0, noBump: true },
        m.at(m.buoy, { along: 2500 + i * 900, up: (i - 1) * 700, across: (i - 1) * -900 })))),
      land('Land aboard the Windward'),
      orbit('Raise the far side of the orbit above 520 km', o => o.apo > 520e3),
    ],
    beats: [
      { t: 1, say: [XO, 'Yard lines are away. She is yours, Captain. The range buoy is twenty kilometres ahead on our orbit.'] },
      { t: 10, say: [XO, 'Point at it and burn, then turn tail-first and brake. A ship this size does not stop because you want it to. Or give the word and the helm will fly it.'] },
      { when: m => m.si === 1, say: [DECK, 'Deck is clear. Kite One is on the rail whenever you like, Captain.'] },
      { when: m => m.si === 2, after: 4, say: [TAC, 'Reyes, tactical. Three drones are out past the buoy. They do not shoot back. Enjoy it while that lasts.'] },
      { when: m => m.stats.shot === 3, say: [TAC, 'Three for three. The last captain needed two passes.'] },
      { when: m => m.si === 4, after: 2, say: [XO, 'One more thing before we go home. Face forward along the orbit and burn: every second of thrust here lifts the far side of our path.'] },
      { when: m => m.si === 4, after: 14, say: [SCI, 'Windward, this is Dr. Rao at the Farside Array. Forgive the interruption. When you are next in a high orbit I may need a ship with good eyes. There is something past the Moon I cannot explain.', 'radio'] },
    ],
    panel: m => m.si >= 2 ? rows('RANGE', '', [{ name: 'DRONES', frac: (m.stats.shot || 0) / 3, text: (m.stats.shot || 0) + ' / 3' }]) : null,
    debrief: (m, r) => r.success
      ? { title: 'She is yours', text: 'The Windward answered her new captain. On the way home the Farside Array called again: Dr. Rao wants a ship in high orbit, and soon.' }
      : { title: 'A hard first day', text: 'The first flight did not go to plan. The yard will have her ready again by morning.' },
    result: (m, r) => ({ lines: [['Drones', (m.stats.shot || 0) + ' / 3'], ['Orbit raised', r.success ? 'yes' : 'no']] }),
  },
  // ------------------------------------------------------------------------------------------------ 2
  {
    id: 'a1-something-in-the-dark', act: 1, n: 2, title: 'Something in the Dark', date: '2089-11-19T03:40:00',
    place: { lat: -8, lon: 96, alt: 1500e3, heading: 75 }, start: { behind: 100 },
    where: 'High Earth orbit, 1,500 km · 19 November 2089', sky: { interloper: 0.012 },
    intro: [
      [SCI, 'Thank you for coming up, Captain. Three of my survey buoys have been reading a mass where there is no mass. I need their memory cores read from close by. Radio would take a week and I do not think we have weeks to argue.'],
      [XO, 'For the log: Dr. Rao is aboard as a guest of the ship. The UNJSC has not approved this flight. I have decided not to ask them.'],
    ],
    brief: ['Dr. Rao of the Farside Array has three survey buoys that disagree with the sky.', 'Take an interceptor out to each buoy and hold your nose on it until its memory is read.', 'Then decide what happens to what you find.'],
    setup(m) {
      m.buoys = [0, 1, 2].map(i => m.spawn('buoy', { name: 'Survey buoy ' + 'ABC'[i], noHit: true }, m.at(m.station, { along: 9000 + i * 7000, up: (i - 1) * 3000, across: (i % 2 ? 1 : -1) * 4000 })));
    },
    steps: m => [
      launch('Launch in an interceptor (L)'),
      scan('Read all three survey buoys', () => m.buoys, { range: 1800, secs: 5 }),
      land('Land aboard the Windward'),
      choice('data', SCI, 'It is real. A planet-sized body, dark, coming in from above the plane. It will pass inside the Moon\'s orbit in four months. Captain, I can send this to the UNJSC under seal, or I can send it to every dish on Earth tonight.', [
        { key: 'open', label: 'Send it to everyone. People have a right to the sky.', set: { openData: true },
          reply: [[SCI, 'Then it is done. By morning every schoolchild will know its name.'], [XO, 'The UNJSC will not thank you. I think I might.']] },
        { key: 'sealed', label: 'Send it under seal. Panic will kill people before the thing arrives.', set: { openData: false },
          reply: [[SCI, 'Under seal, then. I hope the people who open it are braver than I am.'], [XO, 'Quiet buys time. Let us hope somebody spends it well.']] },
      ]),
    ],
    beats: [
      { t: 1, say: [SCI, 'Buoy A is nine kilometres ahead. Get inside two kilometres and keep your nose on it; the reader does the rest.'] },
      { when: m => m.stats.scanned === 1, say: [SCI, 'There. The same pull, the same bearing. That is one instrument agreeing with me. I would like two more.'] },
      { when: m => m.stats.scanned === 2, say: [TAC, 'Captain, whatever he is reading, it is bending the buoys\' orbits. I can see it in the tracking.'] },
      { when: m => m.stats.scanned === 3, say: [SCI, 'All three. Come home, Captain. I need a minute with the numbers, and then I need you to make a choice I am not qualified to make.'] },
    ],
    panel: m => rows('SURVEY', '', m.buoys.map((b, i) => ({ name: 'BUOY ' + 'ABC'[i], frac: Math.min(1, (b.scan || 0) / 5), text: (b.scan || 0) >= 5 ? 'read' : '' }))),
    debrief: (m, r) => ({ title: 'The Interloper', text: m.out.data === 'open'
      ? 'By dawn the whole world had seen Dr. Rao\'s plot. Some cities emptied. Some lit candles. The object had a name by lunchtime: the Interloper.'
      : 'The plot went to nine people under seal. For eleven weeks the world slept well. The object had a name only in one locked room: the Interloper.' }),
    result: m => ({ lines: [['Buoys read', (m.stats.scanned || 0) + ' / 3'], ['The data', m.out.data === 'open' ? 'made public' : 'sealed']] }),
  },
  // ------------------------------------------------------------------------------------------------ 3
  {
    id: 'a1-the-pass', act: 1, n: 3, title: 'The Pass', date: '2090-03-21T14:20:00',
    place: { lat: 28, lon: 15, alt: 900e3, heading: 50 },
    station: { name: 'Meridian Yard', spec: 'station' }, start: { behind: 3500, up: 300 },
    where: 'Earth orbit, 900 km · 21 March 2090', sky: { interloper: 0.16 },
    intro: [
      [XO, 'It passes today. Closest approach in one hour, inside the Moon\'s orbit. The lunar stations have been ordered to evacuate; half of them cannot.'],
      [TAC, 'My brother is on Kepler Deep, Captain. Farside. Their last shuttle left yesterday and he was not on it.'],
      [XO, 'Meridian Yard has four hundred people who could not get down in time. We are what stands between them and whatever the Moon throws off.'],
    ],
    brief: ['The Interloper passes inside the Moon\'s orbit today.', 'Rubble torn from the lunar stations is crossing Earth orbit. Fly an interceptor ahead of the Windward and Meridian Yard and break up what you can.', 'Then lift the ship clear of the debris band.'],
    steps: m => [
      launch('Launch in an interceptor (L)'),
      storm('Break up the rubble before it reaches the ship', { secs: 95, every: 2.0 }),
      land('Land aboard the Windward'),
      orbit('Lift the ship clear: far side of the orbit above 1,100 km', o => o.apo > 1100e3),
    ],
    beats: [
      { t: 2, say: [TAC, 'First returns. Small, fast, a lot of it, coming down the orbit toward us.'], },
      { t: 20, say: [XO, 'Hull strike, frame forty. We can take a few of those. Not many.'], when: m => (m.stats.struck || 0) > 0 },
      { t: 45, say: [SCI, 'Windward, Farside Array. The Moon\'s orbit is changing as I watch. I am reading it in real time. Nobody has ever... I am sorry. Carry on.', 'radio'] },
      { t: 70, say: [TAC, 'Kepler Deep has stopped transmitting. Captain. They have just stopped.'] },
      { when: m => m.si === 2, say: [XO, 'The worst of it is through. Come home, Captain. Reyes, you have the watch if you want it. Or you can stand down.'] },
      { when: m => m.si === 2, after: 6, say: [TAC, 'I will keep the watch.'] },
      { when: m => m.si === 3, after: 2, say: [XO, 'This band will be dirty for weeks. Burn forward and take us above it.'] },
    ],
    panel: m => rows('RSN WINDWARD', '', [{ name: 'HULL', frac: m.carrier.hull / m.carrier.spec.hull, text: Math.round(100 * m.carrier.hull / m.carrier.spec.hull) + '%' },
      { name: 'STRIKES', frac: 0, text: String(m.stats.struck || 0) }]),
    debrief: (m, r) => r.success
      ? { title: 'After the pass', text: 'The Interloper is already falling away into the dark. It took nothing with it but the shape of the Moon\'s orbit, and that was enough. Dr. Rao\'s first estimate: the seasons will not come back.' }
      : { title: 'After the pass', text: 'The Windward limped clear with her hull open in three places. The Interloper is already falling away into the dark, and the Moon is not where it was.' },
    result: m => ({ lines: [['Hull', Math.round(100 * m.carrier.hull / m.carrier.spec.hull) + '%'], ['Strikes taken', String(m.stats.struck || 0)]], hull: m.carrier.hull / m.carrier.spec.hull }),
  },
  // ------------------------------------------------------------------------------------------------ 4
  {
    id: 'a1-rescue', act: 1, n: 4, title: 'Rescue at Kestrel Ring', date: '2090-03-23T07:05:00',
    place: { lat: -20, lon: -110, alt: 780e3, heading: 40 },
    station: { name: 'Kestrel Ring', spec: 'wreck', tumble: [0.012, 0.05, 0.006] }, start: { behind: 2600, up: 400 },
    where: 'Earth orbit, 780 km · 23 March 2090', sky: { interloper: 0.03 },
    intro: [
      [XO, 'Kestrel Ring took a strike during the pass. It is tumbling, it has no power, and there are people alive in two sections. A hundred and four families in the habitat arc. Thirty-one riggers in the dock arm.'],
      [DECK, 'A tug can clamp on to a turning port if the pilot matches the turn. I would not ask anyone else to try it. I am asking you.'],
      [XO, 'Their air is not the same. One section has perhaps four minutes more than the other. You will have to choose who is first.'],
    ],
    brief: ['Kestrel Ring is tumbling and airless in two sections.', 'Fly a tug to each section\'s port, match its turn, and hold until the clamps close. The second section may not have the air to wait.', 'You decide who is first.'],
    setup(m) { m.air = { families: 250, riggers: 250 }; m.people = { families: 104, riggers: 31 }; m.savedHere = 0; m.lostHere = 0; },
    steps: m => {
      const port = { families: [208, 0, 0], riggers: [-208, 0, 0] };
      const run = (key, late) => dock(() => `Dock with the ${key === 'families' ? 'habitat arc (104 families)' : 'dock arm (31 riggers)'}`, () => m.station,
        { port: port[key], range: 30, speed: 9, secs: 3, deadline: () => m.air[key] + (late ? 0 : 60),
          onDone(mm, ok) { if (ok) { mm.savedHere += mm.people[key]; mm.out['saved_' + key] = true; mm.say(key === 'families' ? 'Kestrel habitat' : VARGA, key === 'families' ? 'Seal is good. They are coming across. Children first. Thank you. Thank you.' : 'Clamp is on. Thirty-one coming over. Whoever is flying that tug, I owe you a drink that does not exist yet.', 'radio'); }
            else { mm.lostHere += mm.people[key]; mm.out['saved_' + key] = false; mm.say(XO, key === 'families' ? 'The habitat arc has gone quiet, Captain. A hundred and four.' : 'The dock arm has gone quiet, Captain. Thirty-one.', 'alert'); } } });
      const order = { v: null };
      return [
        reach('Bring the Windward alongside Kestrel Ring', () => m.station, { standoff: 1300, range: 900 }),
        choice('first', XO, 'Two ports, one tug. The riggers in the dock arm could rebuild half the fleet. The habitat arc is families. Who is first, Captain?', [
          { key: 'families', label: 'The habitat arc. The families first.', then: mm => { order.v = ['families', 'riggers']; mm.air.families = mm.time + 150; mm.air.riggers = mm.time + 255; }, reply: [[XO, 'Aye. Families first.']] },
          { key: 'riggers', label: 'The dock arm. We will need those riggers.', then: mm => { order.v = ['riggers', 'families']; mm.air.riggers = mm.time + 150; mm.air.families = mm.time + 255; }, reply: [[XO, 'Aye. The dock arm first. I will tell the habitat we are coming.']] },
        ]),
        launch('Launch in a tug (L)', 'tug'),
        later(() => run(order.v[0], false)),
        later(() => run(order.v[1], true)),
        land('Land aboard the Windward'),
      ];
    },
    beats: [
      { t: 2, say: ['Kestrel habitat', 'Any ship, any ship. Kestrel Ring habitat arc. We are on suit air and candles. There are children here.', 'radio'] },
      { t: 12, say: [VARGA, 'Dock arm, Joss Varga, rigging crew. We have thirty-one and a welding torch for heat. Do not come for us before the families unless you have to. But come.', 'radio'] },
      { when: m => m.playerCraft === 'fighter' && !m.flags.launching, after: 3, say: [DECK, 'The port is the round mark. It moves because the station moves. Fly to it, slow right down, and stay on it. The clamps need three seconds.'] },
    ],
    lose: m => null,
    panel: m => m.si >= 2 ? rows('KESTREL RING AIR', '', ['families', 'riggers'].map(k => ({ name: k === 'families' ? 'HABITAT' : 'DOCK ARM',
      frac: m.out['saved_' + k] === true ? 1 : m.out['saved_' + k] === false ? 0 : Math.max(0, Math.min(1, (m.air[k] - m.time) / 255)),
      text: m.out['saved_' + k] === true ? 'aboard' : m.out['saved_' + k] === false ? 'lost' : mmss(m.air[k] - m.time), bad: m.air[k] - m.time < 45 }))) : null,
    debrief: (m, r) => {
      const f = m.out.saved_families, g = m.out.saved_riggers;
      if (f && g) return { title: 'All of them', text: 'One hundred and thirty-five people came across from Kestrel Ring. Joss Varga was the last out of the dock arm, carrying somebody else\'s child. He shook your hand and did not let go for a while.' };
      if (f) return { title: 'The families', text: 'One hundred and four people came across from the habitat arc. The dock arm went dark with thirty-one riggers inside. One suit made it out on its own an hour later: Joss Varga. He did not shake your hand.' };
      if (g) return { title: 'The riggers', text: 'Thirty-one riggers came across from the dock arm. The habitat arc went dark with a hundred and four people inside. Joss Varga, last out, asked who had been first. Nobody answered him.' };
      return { title: 'Kestrel Ring', text: 'Nobody came across from Kestrel Ring.' };
    },
    result: m => ({ success: m.savedHere > 0, saved: m.savedHere, lost: m.lostHere, lines: [['Brought aboard', String(m.savedHere)], ['Lost', String(m.lostHere)]] }),
  },
  // ------------------------------------------------------------------------------------------------ 5
  {
    id: 'a1-debris-field', act: 1, n: 5, title: 'The Debris Field', date: '2090-04-09T18:30:00',
    place: { lat: 5, lon: 140, alt: 1150e3, heading: 85 }, start: { behind: 100 },
    where: 'Earth orbit, 1,150 km · 9 April 2090', sky: { interloper: 0.008 },
    intro: [
      [XO, 'Nineteen days since the pass and we are still finding escape pods. The beacons run for three weeks. After that they are just metal.'],
      [TAC, 'Six beacons in this field, Captain. Some are nearly out. I have marked the weak ones.'],
      [DECK, 'A tug carries two pods at a time. Meet each one gently or the grapple will not bite. And mind the rubble: it is not on our side.'],
    ],
    brief: ['Six escape pods from the lunar stations are adrift in a debris field. Their air is running out at different rates.', 'Fly a tug: take hold of each pod and bring them back to the Windward, two at a time.', 'You will not have time to be gentle with all of them. Be gentle anyway.'],
    setup(m) {
      const names = ['K-11', 'K-14', 'T-02', 'T-07', 'F-31', 'F-33'], seats = [6, 4, 8, 6, 5, 7];
      m.pods = names.map((n, i) => { const a = i * 1.05 + 0.4, d = 5000 + i * 1300;
        return m.spawn('pod', { name: 'Pod ' + n, people: seats[i], until: 150 + i * 62 + (i % 2) * 40, w: [0.1, 0.2, 0.05] },
          m.at(m.station, { along: Math.cos(a) * d, across: Math.sin(a) * d, up: (i % 3 - 1) * 900 })); });
      for (let i = 0; i < 26; i++) { const a = m.rng() * 6.28, d = 2500 + m.rng() * 9000;
        m.spawn('debris', { name: 'Wreckage', team: 'hazard', size: 1 + m.rng() * 3, hull: 30, dmg: 120, w: [m.rng() - 0.5, m.rng() - 0.5, m.rng() - 0.5] },
          m.at(m.station, { along: Math.cos(a) * d, across: Math.sin(a) * d, up: (m.rng() - 0.5) * 2500 })); }
    },
    steps: m => [
      launch('Launch in a tug (L)', 'tug'),
      grab('Bring the escape pods aboard, two at a time', () => m.pods),
      land('Land aboard the Windward'),
    ],
    beats: [
      { t: 3, say: [TAC, 'Nearest beacon is five kilometres out. The weakest is Pod K-11: two and a half minutes of air.'] },
      { when: m => (m.stats.recovered || 0) >= 1, say: [DECK, 'First pods are on the deck. Six people, cold and very loud about it. Good sign.'] },
      { when: m => m.pods.some(p => p.lostToTime), say: [TAC, 'One of the beacons has stopped, Captain.'] },
      { when: m => m.pods.some(p => p.delivered && p.name === 'Pod F-31'), say: [TAC, 'Captain. Pod F-31. The manifest says Farside, Kepler Deep. There is a Reyes on it. Mateo Reyes. That is my brother. That is my brother.'] },
    ],
    panel: m => rows('ESCAPE PODS', (m.stats.recovered || 0) + ' aboard', m.pods.map(p => ({ name: p.name.replace('Pod ', ''),
      frac: p.delivered ? 1 : p.alive ? Math.max(0, (p.until - m.time) / 500) : 0, text: p.delivered ? 'aboard' : !p.alive ? 'silent' : p.heldBy ? 'in tow' : mmss(p.until - m.time), bad: p.alive && !p.delivered && p.until - m.time < 40 }))),
    debrief: (m, r) => { const got = m.pods.filter(p => p.delivered), n = got.reduce((s, p) => s + p.people, 0), bro = got.some(p => p.name === 'Pod F-31');
      return { title: n ? n + ' from the field' : 'The field', text: (n ? `${n} people came out of the debris field in ${got.length} pods. ` : 'No pod came out of the field. ')
        + (bro ? 'One of them was Mateo Reyes of Kepler Deep. Lieutenant Reyes did not report for his next watch, and nobody wrote it down.' : 'Pod F-31, from Kepler Deep, was not among them. Lieutenant Reyes reported for his next watch on time and said nothing at all.') }; },
    result: m => { const got = m.pods.filter(p => p.delivered); const n = got.reduce((s, p) => s + p.people, 0), all = m.pods.reduce((s, p) => s + p.people, 0);
      return { success: n > 0, saved: n, lost: all - n, set: { brotherSaved: got.some(p => p.name === 'Pod F-31') }, lines: [['Pods aboard', got.length + ' / 6'], ['People', n + ' of ' + all]] }; },
  },
  // ------------------------------------------------------------------------------------------------ 6
  {
    id: 'a1-the-order', act: 1, n: 6, title: 'The Order', date: '2090-06-30T11:00:00',
    place: { lat: 40, lon: -30, alt: 1400e3, heading: 70 },
    station: { name: 'Assembly Point', spec: 'station' }, start: { behind: 30e3, up: -500 },
    where: 'Earth orbit, 1,400 km · 30 June 2090', sky: { interloper: 0.003 },
    intro: [
      [SCI, 'I have finished the model, Captain. The Moon\'s new orbit changes the tides and the tilt. The ice comes down from both poles and it does not stop. Seven years, perhaps eight, before the last harbour closes.'],
      [XO, 'The UNJSC has asked every captain to Assembly Point. A woman named Marsh is going to read something called the Noah Protocol. I am told it is short.'],
    ],
    brief: ['Every captain in the lift fleet has been called to Assembly Point.', 'Bring the Windward in through the last of the rubble and hold beside the station.', 'Administrator Marsh will read the order. What you tell your crew afterwards is up to you.'],
    steps: m => [
      reach('Bring the Windward to Assembly Point', () => m.station, { standoff: 2500 }),
      wait('Hear the order', 30, { warp: 1 }),
      choice('crew', XO, 'You heard the number, Captain. Seats for two million at this yard, one of many, and the selection rules sealed to captains. The crew will ask me what the rules are. What do I tell them?', [
        { key: 'truth', label: 'Tell them all of it. They will carry it better than a secret.', set: { crewKnows: true },
          reply: [[XO, 'All of it, then. Some of them will hate us for it. They will hate us less than if they found out later.']] },
        { key: 'later', label: 'Not yet. Let them have the work before they have the weight.', set: { crewKnows: false },
          reply: [[XO, 'Not yet, then. I will hold it as long as I can. It will not be as long as you think.']] },
      ]),
    ],
    beats: [
      { t: 2, say: [TAC, 'Forty-one ships on the board, Captain. I have never seen the whole fleet in one sky.'] },
      { when: m => m.si === 1, say: [DIR, 'Captains of the lift fleet. I am Helen Marsh. I will read this once. The Earth will not recover. We have, by Dr. Rao\'s count, until the summer of 2097.', 'radio'] },
      { when: m => m.si === 1, after: 9, say: [DIR, 'We will build arks at the stable point behind the Moon. We will lift whoever we can from wherever the ice has not reached. On the tenth of August 2097 the fleet leaves, with whoever is aboard.', 'radio'] },
      { when: m => m.si === 1, after: 19, say: [DIR, 'There will be seats for two million here, and for fewer than seven hundred million across all the fleets. I will not pretend that is a number anyone can live with. This is the Noah Protocol. It is now your orders.', 'radio'] },
    ],
    debrief: (m) => ({ title: 'The Noah Protocol', text: (m.out.crew === 'truth'
      ? 'Okafor read the whole order to the crew in the hangar, with the bay doors open so they could see the Earth while she did it. Four people asked to be put ashore. The rest went back to work.'
      : 'The crew were told there was work to do at the Moon. Most of them had already guessed the rest; guesses are quieter than orders, for a while.')
      + ' The Windward was assigned to the yard at the stable point behind the Moon. Seven years.' }),
    result: m => ({ lines: [['The crew', m.out.crew === 'truth' ? 'were told everything' : 'were told to wait']] }),
  },
];
