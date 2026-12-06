// Act 2, "The Freeze" (2091 to 2094). Eight missions: the yard is staked out behind the Moon, fed with ice, and
// built; the people who are not on any list come for it; and the first ark flies. What the captain did in Act 1
// changes who is speaking and how. Names, dates and numbers are placeholders invented for this fan game.
import { reach, launch, land, clear, grab, dock, orbit, wait, choice, later, beat, escort } from '../sim/mission.js';
import { liftConvoy } from './lifts.js';
import { XO, TAC, DECK, SCI, DIR, VARGA, HALE } from './cast.js';
import { add, scale } from '../physics/vec.js';

const rows = (head, right, list) => ({ head, right, rows: list });
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fmt = n => n.toLocaleString('en-US');
const skip = () => beat(() => {});
/** Varga is with you or against you, depending on Kestrel Ring. */
const warm = s => s.saved_riggers !== false;
const ring = (m, n, d, fn) => { for (let i = 0; i < n; i++) { const a = i * 6.283 / n + 0.5; fn(i, m.at(m.station, { along: Math.cos(a) * d, across: Math.sin(a) * d, up: (i % 2 ? 1 : -1) * d * 0.12 })); } };

export const ACT2 = [
  // ------------------------------------------------------------------------------------------------ 7
  {
    id: 'a2-stake-the-yard', act: 2, n: 7, title: 'Stake the Yard', date: '2091-02-11T08:00:00',
    place: { primary: 'yard', name: 'Stable point' }, start: { behind: 16e3 },
    where: 'The stable point behind the Moon · 11 February 2091',
    intro: s => [
      [SCI, 'Sixty degrees behind the Moon on its orbit there is a place where the pulls of Earth and Moon balance. Anything left there stays. It is the only shipyard nobody has to hold in place.'],
      [XO, 'It is also empty. No station, no dock, no light. The UNJSC wants four anchor beacons set before the first barges arrive.'],
      warm(s) ? [VARGA, 'Varga, with the rigging barges, two days behind you. You came for my people at Kestrel, Captain. Set the corners square and we will build you something on them.', 'radio']
        : [VARGA, 'Varga, with the rigging barges. I am here because nobody else left alive can rig a keel. Do not mistake that for anything else. Set the corners square.', 'radio'],
    ],
    brief: ['The arks will be built at the stable point behind the Moon. Today there is nothing there.', 'Bring the Windward to the survey marker, then fly a tug to each of the four corners and hold there while the anchor beacon sets.', 'Everything the fleet builds in the next six years hangs from these four points.'],
    setup(m) {
      m.mark = m.spawn('buoy', { name: 'Survey marker', noHit: true }, m.at(m.station, {}));
      m.corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, c], i) => m.spawn('buoy', { name: 'Corner ' + (i + 1), noHit: true }, m.at(m.station, { along: a * 2600, across: c * 2600, up: (i % 2 ? 300 : -300) })));
      m.stats.set = 0;
    },
    steps: m => [
      reach('Bring the Windward to the survey marker', () => m.mark, { standoff: 1500 }),
      launch('Launch in a tug (L)', 'tug'),
      ...m.corners.map((c, i) => dock(`Set anchor beacon ${i + 1} of 4`, () => c, { range: 55, speed: 10, secs: 2.5, label: 'SETTING',
        onDone(mm) { c.name = 'Anchor beacon ' + (i + 1); mm.stats.set++; } })),
      land('Land aboard the Windward'),
    ],
    beats: [
      { t: 2, say: [XO, 'Sixteen kilometres to the marker. Look at the scope, Captain. There is nothing on it but us.'] },
      { when: m => m.si === 1, say: [DECK, 'Mule One is loaded with four beacons. Fly to each corner, stop on it, and hold still while it sets. They do not like being rushed.'] },
      { when: m => m.stats.set === 2, say: [SCI, 'Two corners. I can already see them holding. It is a strange thing to be pleased about a place where nothing moves.', 'radio'] },
      { when: m => m.stats.set === 4, say: [XO, 'Four beacons, square to the metre. For the log: the Ark Yard exists.'] },
    ],
    panel: m => m.si >= 1 ? rows('ARK YARD', '', [{ name: 'BEACONS', frac: m.stats.set / 4, text: m.stats.set + ' / 4' }]) : null,
    debrief: m => ({ title: 'Four lights', text: 'Four beacons burn at the stable point behind the Moon. '
      + (warm(m.story) ? 'Varga\'s barges arrived two days later and his riggers were welding before they had unpacked.' : 'Varga\'s barges arrived two days later. He inspected every beacon himself and found nothing to complain about, which seemed to annoy him.')
      + ' The yard needs water before it needs anything else, and the nearest water is at the bottom of the Moon.' }),
    result: m => ({ lines: [['Anchor beacons', m.stats.set + ' / 4']] }),
  },
  // ------------------------------------------------------------------------------------------------ 8
  {
    id: 'a2-ice-from-the-moon', act: 2, n: 8, title: 'Ice from the Moon', date: '2091-09-03T16:30:00',
    place: { primary: 'moon', alt: 110e3, polar: true, sunlit: true, name: 'Polar orbit' }, start: { behind: 100 },
    where: 'Lunar polar orbit, 110 km · 3 September 2091',
    intro: s => [
      [XO, 'The craters at the Moon\'s south pole have not seen the Sun in two billion years. There is ice in them. The yard drinks four hundred tonnes a week.'],
      s.brotherSaved ? [TAC, 'The mass driver at the pole is my brother\'s now, Captain. Mateo asked for the posting. He says somebody pulled him out of the dark once and he would like to throw something back.']
        : [TAC, 'The mass driver at the pole throws a container up every minute or so, Captain. They rise, they hang, and if nobody takes them they fall back. I will call them as they come.'],
      [DECK, 'Same game as the pods, with less screaming. Two containers to a tug. Catch them at the top of their climb, while they are slow.'],
    ],
    brief: ['The Ark Yard needs water, and the water is in the craters at the Moon\'s south pole.', 'A mass driver on the surface throws ice containers up to your orbit. Fly a tug, catch each one near the top of its climb, and bring them aboard two at a time.', 'A container that is not caught falls back to the Moon.'],
    setup(m) {
      m.crates = [0, 1, 2, 3, 4, 5].map(i => { const a = i * 1.1 + 0.7, d = 4200 + i * 1100;
        return m.spawn('crate', { name: 'Container ' + (i + 1), until: 150 + i * 58, w: [0.05, 0.12, 0.03] }, m.at(m.station, { along: Math.cos(a) * d, across: Math.sin(a) * d, up: -600 - (i % 3) * 500 })); });
    },
    steps: m => [
      launch('Launch in a tug (L)', 'tug'),
      grab('Catch the ice containers and bring them aboard', () => m.crates),
      land('Land aboard the Windward'),
    ],
    beats: [
      { t: 2, do: m => m.say(m.story.brotherSaved ? 'Mateo Reyes' : 'Shackleton Driver', m.story.brotherSaved ? 'Windward, Shackleton Driver. Six on the rail for you. Tell my brother he still owes me a watch.' : 'Windward, Shackleton Driver. Six containers on the rail. First is climbing now.', 'radio') },
      { when: m => (m.stats.recovered || 0) >= 2, say: [DECK, 'Two aboard. Eighty tonnes of very old water. The yard will be glad of it.'] },
      { when: m => m.crates.some(c => c.lostToTime), say: [TAC, 'One has gone over the top and is falling back, Captain. It will make a small new crater.'] },
      { when: m => (m.stats.recovered || 0) >= 5, say: [SCI, 'Captain, a note for your log. From here I can measure the Moon\'s new orbit against the old charts. It is eleven hours a month slower. The tides at home have already changed.', 'radio'] },
    ],
    panel: m => rows('ICE CONTAINERS', (m.stats.recovered || 0) + ' aboard', m.crates.map(c => ({ name: String(c.name.replace('Container ', 'NO. ')),
      frac: c.delivered ? 1 : c.alive ? Math.max(0, (c.until - m.time) / 450) : 0, text: c.delivered ? 'aboard' : !c.alive ? 'fell back' : c.heldBy ? 'in tow' : mmss(c.until - m.time), bad: c.alive && !c.delivered && c.until - m.time < 40 }))),
    debrief: (m, r) => { const n = m.crates.filter(c => c.delivered).length;
      return { title: n * 40 + ' tonnes', text: `${n} of six containers came aboard: ${n * 40} tonnes of ice for the yard. `
        + (n >= 5 ? 'Varga\'s riggers had running water for the first time since they arrived, and somebody on the hangar deck made tea with the rest.' : 'It is less than the yard asked for. The riggers will be rationed until the next run.')
        + ' Hauling it out to the stable point the slow way takes nine days. Dr. Rao says there is a faster way, if you trust the Moon to throw you.' }; },
    result: m => { const n = m.crates.filter(c => c.delivered).length; return { success: n > 0, set: { ice: n }, lines: [['Containers aboard', n + ' / 6'], ['Ice', n * 40 + ' tonnes']] }; },
  },
  // ------------------------------------------------------------------------------------------------ 9
  {
    id: 'a2-the-slingshot', act: 2, n: 9, title: 'The Slingshot', date: '2092-03-20T05:15:00',
    place: { primary: 'moon', alt: 100e3, sunlit: true, name: 'Low lunar orbit' }, start: { behind: 100 },
    where: 'Low lunar orbit, 100 km · 20 March 2092',
    intro: s => [
      [SCI, 'If you burn at the lowest point of a low orbit, the Moon gives you back more than you spend. One long burn here and the ice barge reaches the yard in three days instead of nine.'],
      [XO, 'The window is short. Burn late and we come out pointing at nothing. The yard is down to eleven days of water.'],
      [DECK, 'Barge is lashed alongside, Captain. Six hundred tonnes. She will go where the ship goes.'],
    ],
    brief: ['The Windward is in low orbit round the Moon with a barge of ice for the yard.', 'Burn forward along the orbit until the far side of the orbit rises above 9,000 km. That throws the ship and the barge out toward the stable point.', 'The burn window is now. Anything that delays it costs the yard days of water.'],
    setup(m) {
      const e = m.barge = m.spawn('barge', { name: 'Ice barge', kinematic: true, noHit: true });
      const place = (mm, b) => { const p = mm.at(mm.carrier, { across: 420 }); b.pos = p.pos; b.vel = mm.carrier.vel.slice(); b.q = mm.carrier.q.slice(); };
      m.movers.push({ e, place }); place(m, e);
      m.campSaved = 0; m.campLost = 0;
    },
    steps: m => {
      const go = () => m.out.camp === 'rescue';
      return [
        wait('Stand by for the burn window', 16, { warp: 1 }),
        choice('camp', XO, 'Shackleton camp, Captain. Twelve people, their ascent stage has failed, and they are riding two escape pods up on the mass driver because there is nothing else. We are the only ship in reach. If we stop for them we miss the window, and the yard waits nine more days for water. A navy tender can be there in five hours.', [
          { key: 'rescue', label: 'We stop for them. The yard can ration.', set: { iceLate: true },
            then(mm) { mm.pods = [0, 1].map(i => mm.spawn('pod', { name: 'Camp pod ' + 'AB'[i], people: 6, until: mm.time + 175 + i * 70, w: [0.1, 0.15, 0.05] },
              mm.at(mm.carrier, { along: 3800 + i * 2600, up: -1500 - i * 600, across: (i ? -1 : 1) * 1800 }))); },
            reply: [[XO, 'Aye. Lindqvist, a tug on the rail. I will tell the yard to start counting cups.']] },
          { key: 'window', label: 'We keep the window. Send the tender.', set: { iceLate: false },
            then(mm) { mm.campLost = 7; },
            reply: [[XO, 'Aye. Signalling the tender now. Five hours is a long time in a pod.']] },
        ]),
        later(() => go() ? launch('Launch in a tug (L)', 'tug') : skip()),
        later(() => go() ? grab('Bring the two camp pods aboard', () => m.pods) : skip()),
        later(() => go() ? land('Land aboard the Windward') : skip()),
        orbit('Burn forward: lift the far side of the orbit above 9,000 km', o => !(o.el.e < 1) || o.apo > 9000e3),
      ];
    },
    beats: [
      { t: 2, say: [SCI, 'Low point in four minutes. I have marked the burn for you.'] },
      { t: 9, say: ['Shackleton camp', 'Any ship in lunar orbit. Shackleton camp. Our ascent stage is dead. We are going up on the driver in the pods. Somebody please be there.', 'radio'] },
      { when: m => m.pods && m.pods.some(p => p.delivered), say: [DECK, 'First pod is on the deck. Six miners, frostbite and bad language. They will live.'] },
      { when: m => m.pods && m.pods.some(p => p.lostToTime), say: [XO, 'The pod has passed the top of its arc, Captain. It is going back down.', 'alert'] },
      { when: m => m.cur && m.cur.shipHelm && m.out.camp === 'rescue', after: 2, say: [SCI, 'The good window is gone. Burn anyway; we will take the slow road. I have seen worse reasons to be late.'] },
      { when: m => m.cur && m.cur.shipHelm && m.out.camp === 'window', after: 2, say: [SCI, 'Now, Captain. Forward along the orbit, everything she has.'] },
    ],
    panel: m => m.pods ? rows('SHACKLETON CAMP', '', m.pods.map(p => ({ name: p.name.replace('Camp pod ', 'POD '), frac: p.delivered ? 1 : p.alive ? Math.max(0, (p.until - m.time) / 250) : 0,
      text: p.delivered ? 'aboard' : !p.alive ? 'lost' : p.heldBy ? 'in tow' : mmss(p.until - m.time), bad: p.alive && !p.delivered && p.until - m.time < 40 }))) : null,
    debrief: (m, r) => {
      if (m.out.camp === 'rescue') { const n = m.pods.filter(p => p.delivered).length * 6;
        return { title: n ? `Late, with ${n === 12 ? 'twelve' : 'six'} more aboard` : 'Late', text: (n ? `${n} miners from Shackleton camp are in the Windward's sick bay. ` : 'Neither pod was caught. ')
          + 'The barge reached the yard nine days late. Varga had the riggers on a litre a day by then. ' + (warm(m.story) ? 'He sent one line: "You stopped. Good."' : 'He sent one line: "So now you stop for people."') }; }
      return { title: 'On time', text: 'The barge reached the yard in three days and the riggers never knew how close the tanks had come. The navy tender reached Shackleton camp in five hours and forty minutes. Five of the twelve were still alive. Nobody on the Windward said anything about it at dinner.' };
    },
    result: m => { const n = m.pods ? m.pods.filter(p => p.delivered).length * 6 : 0, lost = m.pods ? 12 - n : m.campLost;
      return { saved: n, lost, lines: [['Ice to the yard', m.out.camp === 'rescue' ? 'nine days late' : 'on time'], ['Shackleton camp', m.pods ? n + ' of 12 aboard' : '5 of 12 lived']] }; },
  },
  // ------------------------------------------------------------------------------------------------ 10
  {
    id: 'a2-keel', act: 2, n: 10, title: 'Keel', date: '2092-10-08T12:00:00',
    place: { primary: 'yard' }, station: { name: 'Ark Yard', spec: 'yard' }, start: { behind: 4200, up: 500 },
    where: 'The Ark Yard · 8 October 2092',
    intro: s => [
      [XO, 'A year and a half ago this was four beacons. Now there is a cradle a kilometre long, and three keel sections waiting on the barges to be put in it.'],
      warm(s) ? [VARGA, 'Each section is four thousand tonnes, Captain. My people could walk them in with hand lines if we had a month. We do not. I want your tug and your hands.', 'radio']
        : [VARGA, 'Each section is four thousand tonnes. I would rather a rigger flew this, but the UNJSC says the Windward has the only tug with the legs. So. Do not scratch them.', 'radio'],
      [DECK, 'One section at a time, Captain. It will feel like towing a building, because it is one.'],
    ],
    brief: ['The first ark\'s keel is laid today: three sections, each the size of a city block.', 'Fly a tug to each section on the barge line, take hold of it, and bring it slowly into the yard cradle.', 'Varga will want a decision about his crews before you start.'],
    setup(m) {
      m.station.stage = 0;
      m.sections = [0, 1, 2].map(i => m.spawn('section', { name: 'Keel section ' + (i + 1), w: [0, 0, 0], onDeliver(mm) { mm.station.stage = (mm.stats.recovered || 0); } },
        m.at(m.station, { along: -1500 + i * 900, across: 4600 + i * 500, up: 700 - i * 500 })));
    },
    steps: m => [
      wait('Stand by', 6, { warp: 1, silent: true }),
      choice('pace', VARGA, 'Before you launch, Captain. The UNJSC wants this keel closed by the new year. I can do it if I run double shifts in the cradle. Tired riggers make mistakes, and out here a mistake is a funeral. Or I keep safe shifts and we close in March. The yard is yours to pace.', [
        { key: 'fast', label: 'Double shifts. Every week we lose is paid for on the ice.', set: { yardPace: 'fast' }, reply: [[VARGA, 'Double shifts. I will tell them it came from the captain.', 'radio']] },
        { key: 'safe', label: 'Safe shifts. I will not build an ark out of dead riggers.', set: { yardPace: 'safe' }, reply: [[VARGA, 'Safe shifts. The UNJSC will shout. Let them come out here and shout.', 'radio']] },
      ]),
      launch('Launch in a tug (L)', 'tug'),
      grab('Tow the three keel sections into the yard cradle', () => m.sections, { capacity: 1, to: () => m.station, range: 430, toName: 'the yard cradle' }),
      land('Land aboard the Windward'),
    ],
    beats: [
      { when: m => m.stats.recovered === 1, say: ['Yard control', 'Section one is in the cradle. Clamps closing. That is a keel, Windward.', 'radio'] },
      { when: m => m.stats.recovered === 2, say: [DECK, 'Two in. You are getting the feel of it. Do not get cocky with four thousand tonnes on the line.'] },
      { when: m => m.stats.recovered === 3, say: [VARGA, 'Three for three and not a scratch. Come and see her from the cradle some time, Captain. She already looks like something.', 'radio'] },
    ],
    panel: m => m.si >= 2 ? rows('ARK ONE KEEL', '', [{ name: 'SECTIONS', frac: (m.stats.recovered || 0) / 3, text: (m.stats.recovered || 0) + ' / 3' }]) : null,
    debrief: m => ({ title: 'A keel', text: 'Three sections lie end to end in the cradle: twelve hundred metres of spine for a ship that will carry forty thousand people. '
      + (m.out.pace === 'fast' ? 'The cradle lights now burn round the clock. Varga has stopped sleeping on a schedule anybody can follow.' : 'The UNJSC sent a formal note about the March date. Okafor filed it under a coffee cup.')
      + ' Work this size can be seen from a long way off, and not everyone looking at it has a seat.' }),
    result: m => ({ lines: [['Keel sections', (m.stats.recovered || 0) + ' / 3'], ['Yard shifts', m.out.pace === 'fast' ? 'double' : 'safe']] }),
  },
  // ------------------------------------------------------------------------------------------------ 11
  {
    id: 'a2-the-first-raid', act: 2, n: 11, title: 'The First Raid', date: '2093-05-17T21:40:00',
    place: { primary: 'yard' }, station: { name: 'Ark Yard', spec: 'yard' }, start: { behind: 3600, up: 600 },
    where: 'The Ark Yard · 17 May 2093',
    intro: s => [
      [TAC, 'Three drives, Captain, coming up from Earth on a slow transfer. No transponders. They have been coasting for six days to get here.'],
      [XO, 'The ice is at the fiftieth parallel. Whole regions have been told there is no lift site for them. Some of those regions have shipyards.'],
      s.crewKnows === false ? [DECK, 'The deck crew are asking who these people are, Captain. I have told them I do not know. I notice you have not told them either.']
        : [DECK, 'The deck crew know exactly who these people are, Captain. That does not make it easier to launch against them. It makes it possible.'],
    ],
    brief: ['Three unknown ships are closing on the Ark Yard. The supply barges are outside the cradle and cannot move.', 'Launch in an interceptor and drive them off. A ship that is badly hit will break away; you do not have to destroy anyone.', 'There will be something to decide afterwards.'],
    setup(m) {
      m.station.stage = 3;
      m.barges = [0, 1].map(i => m.spawn('barge', { name: i ? 'Parts barge' : 'Ice barge', prey: true }, m.at(m.station, { along: 1700 - i * 3400, across: -2100, up: 300 })));
    },
    steps: m => [
      beat(mm => { mm.wave = mm.raid(3, { from: 21e3, near: mm.barges[0], names: ['Raider One', 'Raider Two', 'Raider Three'] }); }),
      launch('Launch in an interceptor (L)'),
      clear('Drive the raiders away from the barges', mm => mm.wave),
      choice('crippled', TAC, 'One of them is not running, Captain. Raider Two. Her drive is slag and she is venting. I read about twenty people aboard. They are not asking for anything. They have just stopped.', [
        { key: 'aboard', label: 'Bring them aboard. All of them.', set: { raidersAboard: true }, then(mm) { mm.taken = 20; },
          reply: [[XO, 'Aye. Tugs away. I will have the marines unarmed and the galley open. In that order.'], [HALE, 'Windward. This is Tomas Hale. You have twenty of mine. I will remember which way you turned.', 'raider']] },
        { key: 'beacon', label: 'Tow her clear of the yard and leave a beacon for her own people.', set: { raidersAboard: false },
          reply: [[XO, 'Aye. A beacon and a day of air. It is more than the list gave them.'], [HALE, 'Windward. This is Tomas Hale. We will collect our own. We always have.', 'raider']] },
      ]),
      land('Land aboard the Windward'),
    ],
    beats: [
      { t: 3, say: ['Yard control', 'Windward, Yard. Two hundred riggers out on the cradle and nowhere to put them. Whatever you are going to do, do it out there, not in here.', 'radio'] },
      { when: m => m.wave && m.wave.every(r => r.beaten || !r.alive), say: [TAC, 'They are breaking off. All three.'] },
    ],
    onHail: m => m.say('Unknown ship', 'Ark Yard. We counted your seats. Two million. We are from places that got none of them. We will take the barges and go.', 'raider'),
    onBreakOff: m => m.say('Unknown ship', m.drivenOff === 1 ? 'We are hit. Pulling out.' : m.drivenOff === 2 ? 'Fall back. Fall back to the transfer.' : 'Enough.', 'raider'),
    onLost: (m, e) => { if (e.kind === 'barge') m.say('Yard control', `The ${e.name.toLowerCase()} is gone.`, 'radio'); },
    panel: m => rows('SUPPLY BARGES', '', m.barges.map(b => ({ name: b.name.replace(' barge', '').toUpperCase(), frac: Math.max(0, b.hull / b.spec.hull), text: b.alive ? Math.round(100 * b.hull / b.spec.hull) + '%' : 'lost', lost: !b.alive, bad: b.hull < b.spec.hull * 0.35 }))),
    debrief: (m, r) => ({ title: m.out.crippled === 'aboard' ? 'Twenty more' : 'The first raid', text: (m.barges.every(b => b.alive) ? 'Both barges are still on their lines. ' : 'The yard lost a barge it could not spare. ')
      + (m.out.crippled === 'aboard' ? 'Twenty people from the crippled raider are in the Windward\'s hold: welders, a doctor, four children. Varga looked at their hands and took eleven of them on at the cradle the same week.'
        : 'The crippled raider was towed clear with a beacon and a day of air. Her own people took her off within the hour. They had been closer than Reyes thought.')
      + ' Their captain gave his name: Tomas Hale. He said there were more ships being built.' }),
    result: (m, r) => ({ success: m.barges.some(b => b.alive), saved: m.taken || 0, lines: [['Barges kept', m.barges.filter(b => b.alive).length + ' / 2'], ['Raiders driven off', r.drivenOff + ' / 3'], ['The crippled ship', m.out.crippled === 'aboard' ? '20 brought aboard' : 'left a beacon']] }),
  },
  // ------------------------------------------------------------------------------------------------ 12
  {
    id: 'a2-dark-cities', act: 2, n: 12, title: 'Dark Cities', date: '2093-12-21T23:05:00',
    place: { lat: 48.5, lon: -62, alt: 420e3, heading: 58, lead: 120, site: { name: 'Lift Site 2, Gulf of St. Lawrence', lat: 48.5, lon: -62 } },
    station: { name: 'Terminal Two', spec: 'station' }, start: { behind: 18e3 },
    where: 'Low Earth orbit, 420 km · 21 December 2093',
    intro: s => [
      [XO, 'Midwinter. From up here you used to be able to read the coast of a continent by its lights. Count them tonight, Captain. I did. It did not take long.'],
      [TAC, 'Lift Site 2 on the Gulf of St. Lawrence closes with this lift. The harbour froze in October. Two drop-ships, eight hundred seats each, and the pad says there are more people at the fence than seats.'],
      [DECK, 'A drop-ship\'s drive hates the cold. If one falters on the climb, a tug can clamp on and feed it power. I have a Mule rigged for it.'],
    ],
    brief: ['The last lift from the Gulf of St. Lawrence is climbing to Terminal Two with two drop-ships.', 'Bring the Windward to the terminal and stand by in a tug. If a drop-ship\'s drive falters, clamp on above its hub and hold there while the tug feeds it power.', 'First, the pad wants an answer about how many people to load.'],
    setup(m) { m.convoy = liftConvoy(m, { names: ['Plover', 'Curlew'], site: m.sc.place.site, preroll: 420 }); m.stall = null; },
    steps: m => {
      const C = m.convoy, over = () => !C.flying().length, weak = () => C.lifters[1];
      return [
        wait('Stand by', 6, { warp: 1, silent: true }),
        choice('load', 'Lift Site 2', 'Windward, Lift Site 2. Both drop-ships are at their rated eight hundred. There are three hundred more at the fence and this pad does not open again. I can put them aboard in the aisles. The drives will run hot. Your call, Captain: you are the escort.', [
          { key: 'over', label: 'Load them. Everyone at the fence.', set: { overloaded: true }, then(mm) { for (const l of C.lifters) l.people = 950; },
            reply: [['Lift Site 2', 'Loading. Nine hundred and fifty each. God help the drives.', 'radio'], [DECK, 'I will have the Mule warm, Captain.']] },
          { key: 'rated', label: 'Rated load. A drop-ship that falls saves nobody.', set: { overloaded: false },
            reply: [['Lift Site 2', 'Rated load. Understood. I will be the one to tell them.', 'radio']] },
        ]),
        reach('Bring the Windward to Terminal Two', () => m.station, { standoff: 3000, giveUp: mm => mm.time >= 156 }),
        launch('Launch in a tug (L)', 'tug', { skipIf: over }),
        wait('Stand by the drop-ships as they climb', mm => C.tauOf(weak()) < 95 || over(), { warp: 2, aim: () => weak(), ref: () => weak(),
          craftGoal: mm => ({ ...mm.at(weak(), { up: 500 }), vmax: 600 }),
          end(mm) { const l = weak(); if (!l.alive) return; l.stalled = true; mm.stall = mm.time + (mm.out.load === 'over' ? 85 : 140);
            mm.say('Drop-ship Curlew', mm.out.load === 'over' ? 'Windward, Curlew. Drive is over temperature and dropping out. We are holding on the reserve. Ninety seconds, no more.' : 'Windward, Curlew. Ice in the drive housing. We are holding on the reserve. Two minutes, perhaps a little more.', 'alert'); } }),
        dock('Clamp on above Curlew\'s hub and feed her drive', () => weak(), { port: [0, 34, 0], range: 50, speed: 12, secs: 4, label: 'POWER LINK', deadline: mm => mm.stall,
          onDone(mm, ok) { const l = weak(); l.stalled = false;
            if (ok) mm.say('Drop-ship Curlew', 'Drive is back. We are climbing. Whoever you are in that tug: thank you.', 'radio');
            else if (l.alive) { l.alive = false; mm.world.emit('destroyed', { id: l.id, kind: 'lifter', name: l.name, pos: l.pos.slice() }); } } }),
        wait('See the drop-ships dock', over, { warp: 4, ref: () => C.flying()[0], aim: () => C.flying()[0] }),
        land('Land aboard the Windward'),
      ];
    },
    beats: [
      { when: m => m.si === 2, after: 3, say: [XO, 'Take us in to the terminal, Captain. Eighteen kilometres.'] },
      { when: m => m.si >= 2, after: 40, say: [SCI, 'Captain, for what it is worth: the grid for the whole river valley went down at six this evening, local. That is why you cannot find the city. It is still there. It is only dark.', 'radio'] },
      { when: m => m.si === 4, after: 4, say: [DECK, 'Sit above Curlew, Captain. She is the old one. If anything lets go tonight it will be her.'] },
      { when: m => m.si === 6 && m.convoy.lifters[1].alive, after: 3, say: ['Terminal Two', 'Windward, Terminal Two. We have both on the scope and the arms are open.', 'radio'] },
    ],
    onLost: (m, e) => { if (e.kind === 'lifter') m.say('Terminal Two', `We have lost ${e.short}. ${fmt(e.people)} people.`, 'alert'); },
    panel: m => m.stall && m.convoy.lifters[1].stalled ? rows('CURLEW', '', [{ name: 'RESERVE', frac: Math.max(0, (m.stall - m.time) / 140), text: mmss(m.stall - m.time), bad: m.stall - m.time < 30 }]) : (m.si >= 2 ? m.convoy.panel() : null),
    debrief: (m, r) => { const all = m.convoy.lifters.reduce((n, l) => n + l.people, 0), lostL = m.convoy.lifters.filter(l => !l.alive).length;
      return { title: !lostL && m.out.load === 'over' ? 'Everyone at the fence' : 'The last lift from the Gulf',
        text: (lostL ? `Curlew's drive failed before the tug could hold her. ${fmt(r.saved)} people reached Terminal Two; ${fmt(all - r.saved)} did not. ` : `${fmt(r.saved)} people reached Terminal Two. `)
          + (m.out.load === 'over' ? (lostL ? 'The three hundred from the fence were split between the two drop-ships. Half of them were on Curlew.' : 'Three hundred of them had been outside the fence that afternoon.') : 'Three hundred people watched the last drop-ships leave the Gulf of St. Lawrence from behind a fence. The pad chief stayed with them.')
          + ' Lift Site 2 is closed. The ice is at the forty-eighth parallel.' }; },
    result: m => { const saved = m.convoy.safe(), all = m.convoy.lifters.reduce((n, l) => n + l.people, 0);
      return { success: saved > 0, saved, lost: all - saved, lines: [['People aboard', fmt(saved)], ['Drop-ships lost', String(m.convoy.lifters.filter(l => !l.alive).length)], ['Left at the fence', m.out.load === 'over' ? '0' : '300']] }; },
  },
  // ------------------------------------------------------------------------------------------------ 13
  {
    id: 'a2-guard-the-yard', act: 2, n: 13, title: 'Guard the Yard', date: '2094-06-02T04:20:00',
    place: { primary: 'yard' }, station: { name: 'Ark Yard', spec: 'yard' }, start: { behind: 3800, up: -500 },
    where: 'The Ark Yard · 2 June 2094',
    intro: s => [
      [TAC, 'Six drives this time, Captain, in two groups. Hale has been building, like he said.'],
      s.raidersAboard ? [XO, 'Eleven of the people we took off his ship last year are out on that cradle tonight with welding torches. I do not know what that is worth. We may be about to find out.']
        : [XO, 'The hull is half plated. One hit in the wrong frame and two years of work opens like a tin. We hold them outside the barge line.'],
      s.yardPace === 'fast' ? [VARGA, 'Yard is on double shifts, so I have four hundred people outside and no time to bring them in. Keep them off us, Windward.', 'radio']
        : [VARGA, 'Night shift is small. I have them in the shelters already. Break what you have to, Captain; steel we can replace.', 'radio'],
    ],
    brief: ['Six raiders are closing on the Ark Yard in two groups. The ark\'s hull is half plated and the barges are outside.', 'Launch in an interceptor and drive off the first group. Their captain, Tomas Hale, will want to talk.', 'What you say to him decides whether the second group comes in.'],
    setup(m) {
      m.station.stage = 4;
      m.barges = [0, 1].map(i => m.spawn('barge', { name: i ? 'Plate barge' : 'Ice barge', prey: true }, m.at(m.station, { along: 1900 - i * 3600, across: -2200, up: -200 })));
    },
    steps: m => [
      beat(mm => { mm.wave = mm.raid(3, { from: 22e3, near: mm.barges[0] }); }),
      launch('Launch in an interceptor (L)'),
      clear('Drive off the first group', mm => mm.wave),
      choice('barge', HALE, m.story.raidersAboard
        ? 'Windward. Hale. You took twenty of mine aboard last year when you could have left them. So I am asking, this once, instead of shooting. Give me the ice barge. Six hundred tonnes of water keeps four thousand people alive on the ice till spring. Give it to me and my second group turns round.'
        : 'Windward. Hale. I have three more ships behind me and you have one. I did not come for your ark. Give me the ice barge. Six hundred tonnes of water keeps four thousand people alive on the ice till spring. Give it to me and we go.', [
        { key: 'give', label: 'Take the barge. Tell your people where it came from.', set: { gaveBarge: true },
          then(mm) { const b = mm.barges[0]; b.prey = false; b.given = true; b.noHit = true; b.name = 'Ice barge (Hale)'; },
          reply: [[HALE, 'Then we are done here. For today. I will tell them.', 'raider'], [XO, 'The yard goes back on rations, Captain. Varga will have something to say. So will the UNJSC.']] },
        { key: 'refuse', label: 'No. That water is forty thousand seats. Turn round.', set: { gaveBarge: false },
          reply: [[HALE, 'Forty thousand seats, and none of them ours. Second group, go.', 'raider'], [TAC, 'Three more drives lighting up, Captain. They are coming in hot.', 'alert']] },
      ]),
      later(() => m.out.barge === 'refuse' ? clear('Drive off the second group', mm => (mm.wave2 = mm.raid(3, { from: 16e3, near: mm.barges[0], tough: 1.25, names: ['Raider Four', 'Raider Five', 'Raider Six'] }))) : skip()),
      land('Land aboard the Windward'),
    ],
    beats: [
      { when: m => m.wave && m.wave.every(r => r.beaten || !r.alive), say: [TAC, 'First group is breaking off. The second is holding at fifteen kilometres. Waiting for something.'] },
      { when: m => m.wave2 && m.wave2.every(r => r.beaten || !r.alive), say: [TAC, 'Second group is running. The board is clear, Captain.'] },
    ],
    onBreakOff: m => m.say('Unknown ship', ['Hit. Breaking off.', 'Drive is gone. Pulling out.', 'Falling back.', 'We are done. Out.', 'Hale, we cannot hold. Leaving.', 'Enough!'][Math.min(5, m.drivenOff - 1)], 'raider'),
    onLost: (m, e) => { if (e.kind === 'barge') m.say('Yard control', `The ${e.name.toLowerCase()} is gone.`, 'radio'); },
    panel: m => rows('SUPPLY BARGES', '', m.barges.map(b => ({ name: b.name.replace(' barge', '').replace(' (Hale)', '').toUpperCase(), frac: Math.max(0, b.hull / b.spec.hull), text: b.given ? 'given' : b.alive ? Math.round(100 * b.hull / b.spec.hull) + '%' : 'lost', lost: !b.alive, bad: b.hull < b.spec.hull * 0.35 }))),
    debrief: (m, r) => ({ title: m.out.barge === 'give' ? 'Six hundred tonnes' : 'The yard holds',
      text: (m.out.barge === 'give' ? 'Hale\'s ships took the ice barge in tow and left without firing again. The yard went back to a litre a day. The UNJSC opened an inquiry into the captain of the Windward and then, quietly, closed it. Somewhere on the ice, four thousand people have water until spring.'
        : (m.barges[0].alive ? 'Both groups were driven off and the ice barge is still on its line. ' : 'Both groups were driven off, but the ice barge was holed and lost; nobody will drink it now. ') + 'Hale\'s last transmission was a list of names: the towns his crews came from. Reyes copied it down without being asked.')
        + (m.story.yardPace === 'fast' ? ' Two riggers died that week in the cradle, in an accident on the fourth hour of a second shift. The plating did not stop.' : '') }),
    result: (m, r) => ({ success: true, lost: m.story.yardPace === 'fast' ? 2 : 0, lines: [['Raiders driven off', r.drivenOff + (m.out.barge === 'give' ? ' / 3' : ' / 6')], ['Ice barge', m.out.barge === 'give' ? 'given to Hale' : m.barges[0].alive ? 'kept' : 'lost']] }),
  },
  // ------------------------------------------------------------------------------------------------ 14
  {
    id: 'a2-first-ark', act: 2, n: 14, title: 'The First Ark', date: '2094-11-30T10:00:00',
    place: { primary: 'yard' }, station: { name: 'Ark Yard', spec: 'yard' }, start: { behind: 5200, up: 900, across: 1200 },
    where: 'The Ark Yard · 30 November 2094',
    intro: s => [
      [XO, s.yardPace === 'fast' ? 'Ark One, Captain. Finished four months early, and I can tell you the name of each rigger that cost.' : 'Ark One, Captain. Finished three months late, with every rigger who started her still alive to see it.'],
      [SCI, 'Twelve hundred metres. Forty thousand berths. I have checked the arithmetic on two million seats many times. It needs forty-nine more of these, and three years.'],
      warm(s) ? [VARGA, 'She is ready for her trial burn. I would like the Windward beside her when she first moves, Captain. My people asked for you by name.', 'radio']
        : [VARGA, 'She is ready for her trial burn. The UNJSC has assigned the Windward as escort. Try to keep up.', 'radio'],
    ],
    brief: ['Ark One is finished and leaves the cradle today for her first trial burn.', 'Bring the Windward alongside, then stay with her as she gets under way.', 'Varga has a request before she moves, and Administrator Marsh has something to say after.'],
    setup(m) {
      m.station.stage = 0;
      const a = m.ark = m.spawn('ark', { name: 'Ark One', kinematic: true, noHit: true, off: 0, spd: 0, go: false });
      const place = (mm, e, dt) => { const f = mm.frame(mm.station);
        if (e.go) { e.spd = Math.min(60, e.spd + 0.9 * dt); e.off += e.spd * dt; }
        e.pos = add(mm.station.pos, scale(f.along, e.off)); e.vel = add(mm.station.vel, scale(f.along, e.spd)); e.q = mm._frameQ(mm.station); e.throttle = e.go ? 1 : 0; };
      m.movers.push({ e: a, place }); place(m, a, 0);
    },
    steps: m => [
      reach('Bring the Windward alongside Ark One', () => m.ark, { standoff: 2400, range: 1600 }),
      choice('list', VARGA, warm(m.story)
        ? 'One thing before she moves, Captain. My riggers built every frame of her. Thirty-one of them came off Kestrel Ring with me. Their families are on no list. A captain\'s signature can put names on Ark One\'s manifest. I am asking you to sign.'
        : 'One thing before she moves. My riggers built every frame of her, and their families are on no list. A captain\'s signature can put names on her manifest. I would not ask you for water in a desert. I am asking you for this.', [
        { key: 'sign', label: 'I will sign. They built her; they sail in her.', set: { riggersListed: true },
          reply: [[VARGA, warm(m.story) ? 'Then I owe you twice. I do not like owing. I will get used to it.' : 'Huh. I did not think you would. I will tell them who signed.', 'radio'], [XO, 'That is four hundred berths the UNJSC had promised elsewhere, Captain. For the log: I would have signed too.']] },
        { key: 'refuse', label: 'The list is not mine to change. If I open it for you I open it for everyone.', set: { riggersListed: false },
          reply: [[VARGA, 'Everyone. Yes. That is the trouble with it, is it not. Cast her off.', 'radio'], [XO, 'He will finish the other arks, Captain. He is that kind of man. He will not forget either.']] },
      ]),
      beat(mm => { mm.ark.go = true; mm.say('Ark One', 'Yard, Ark One. Lines are away. Main drives in three, two, one.', 'radio'); }),
      escort('Stay with Ark One through her trial burn', () => m.ark, { secs: 55, range: 7000 }),
      wait('Hear the Director', 26, { warp: 1 }),
    ],
    beats: [
      { t: 2, say: ['Yard control', 'Windward, Yard. Cradle arms are open. She is all yours to walk out.', 'radio'] },
      { when: m => m.ark.spd > 30, say: [DECK, 'Look at her go. Forty thousand berths and she moves like she means it.'] },
      { when: m => m.si === 4, say: [DIR, 'All ships, this is Marsh. Ark One is under her own power. The lifts begin in the spring, from every site the ice has left us.', 'radio'] },
      { when: m => m.si === 4, after: 9, say: [DIR, 'I am told there are people who will try to stop them. I am also told why. Captains: you will be asked to choose between a drop-ship and the people shooting at it. I cannot give you an order that makes that easier.', 'radio'] },
      { when: m => m.si === 4, after: 19, say: [XO, 'Two years and eight months, Captain. Then the fleet leaves with whoever is aboard.'] },
    ],
    panel: m => m.si >= 3 ? rows('ARK ONE', '', [{ name: 'TRIAL BURN', frac: Math.min(1, (m.stats.kept || 0) / 55), text: Math.round(m.ark.spd) + ' m/s' }]) : null,
    debrief: m => ({ title: 'Under her own power', text: 'Ark One ran her trial and came back to the yard under her own power. '
      + (m.out.list === 'sign' ? 'Four hundred names went on to her manifest in the captain\'s hand: the riggers of the Ark Yard and their families. The UNJSC has asked for an explanation in writing.' : 'Her manifest is unchanged. Varga went back to the cradle the same hour and started on Ark Two.')
      + ' The lifts begin in March. The ice is at the Carolinas.' }),
    result: m => ({ saved: m.out.list === 'sign' ? 400 : 0, lines: [['Ark One', 'trial complete'], ['Riggers\' families', m.out.list === 'sign' ? 'on the manifest' : 'not listed']] }),
  },
];
