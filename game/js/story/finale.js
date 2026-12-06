// The last day: 10 August 2097. The fleet leaves with whoever is aboard. What the captain did over eight years
// decides who that is. Names, dates and numbers are placeholders invented for this fan game.
import { reach, launch, land, grab, wait, choice, later, beat, escort } from '../sim/mission.js';
import { XO, TAC, DECK, SCI, DIR, VARGA, HALE, SORENSEN } from './cast.js';
import { add, scale } from '../physics/vec.js';

const fmt = n => n.toLocaleString('en-US');
const rows = (head, right, list) => ({ head, right, rows: list });
const skip = () => beat(() => {});
const warm = s => s.saved_riggers !== false;

/** An ark in the departure line. It holds beside the yard until the fleet is given the word, then gets under way. */
function fleetArk(m, name, off) {
  const a = m.spawn('ark', { name, kinematic: true, noHit: true, run: 0, spd: 0 });
  const place = (mm, e, dt) => { const f = mm.frame(mm.station);
    if (mm.fleetGo) { e.spd = Math.min(60, e.spd + 0.8 * dt); e.run += e.spd * dt; }
    e.pos = add(mm.station.pos, add(add(scale(f.along, off.along + e.run), scale(f.up, off.up || 0)), scale(f.across, off.across || 0)));
    e.vel = add(mm.station.vel, scale(f.along, e.spd)); e.q = mm._frameQ(mm.station); e.throttle = mm.fleetGo ? 1 : 0; };
  m.movers.push({ e: a, place }); place(m, a, 0); return a;
}

export const FINALE = [
  // ------------------------------------------------------------------------------------------------ 25
  {
    id: 'f-the-tenth-of-august', act: 4, n: 25, title: 'The Tenth of August', date: '2097-08-10T09:00:00',
    place: { primary: 'yard' }, station: { name: 'Ark Yard', spec: 'yard' }, start: { behind: 6200, up: 900, across: -1400 },
    where: 'The Ark Yard · 10 August 2097',
    intro: s => [
      [XO, 'The tenth of August, Captain. Eight years and a few months since Dr. Rao asked you to look at a patch of sky. The fleet burns at noon.'],
      [SCI, 'The numbers have not changed. The fleet burns at noon and the arks have fuel for one attempt, no more. Whatever is coming for the Earth arrives today; there is no second window, because after today there is nothing to leave from.', 'radio'],
      s.haleDeal === 'hull' ? [VARGA, warm(s) ? 'The thirteenth hull is out of the cradle and holding air. My riggers named her Kestrel. Nobody asked the UNJSC. Hale\'s people have been boarding her since Thursday.' : 'The thirteenth hull is out of the cradle. The riggers named her Kestrel. You do not get a say in that. Hale\'s people are aboard.', 'radio']
        : s.haleDeal === 'carry' ? [HALE, 'Windward, Long Winter. I am holding off Ark One with every one of them in four pods. You gave your word. I am here to see what it weighs.', 'raider']
          : [TAC, 'The Long Winter is holding fifteen kilometres out, Captain. Hale and two ships. They are not closing. They are just there. I think they came to watch us leave.'],
      s.cruiserAlly ? [SORENSEN, 'Halcyon is on the flank. I intend to be the last ship out, Captain, behind you. It is a navy habit. Indulge me.', 'radio']
        : [DECK, 'Hangar is rigged for the long dark, Captain. Everything that can be tied down is tied down. Some things that cannot be, too.'],
    ],
    brief: ['It is the last morning. The arks are in line outside the yard and the fleet burns for the transfer orbit at noon.',
      'Bring the Windward to her station beside Ark One. There is unfinished business on the way, and it depends on what you have promised.',
      'Then Administrator Marsh will ask one last thing of you, and the fleet will go.'],
    setup(m) {
      const s = m.story;
      m.station.stage = s.haleDeal === 'hull' ? 0 : 2;
      m.arks = [fleetArk(m, 'Ark One', { along: 4200, across: 1500, up: 300 }), fleetArk(m, 'Ark Two', { along: 6400, across: -900, up: -500 }), fleetArk(m, 'Ark Seven', { along: 8800, across: 2300, up: 900 })];
      if (s.haleDeal === 'hull') m.kestrel = fleetArk(m, 'Kestrel', { along: 2000, across: -2600, up: 100 });
      const lwOff = s.haleDeal === 'carry' ? { along: 1600, across: -1000, up: 500 } : { along: 1200, across: -13500, up: 2300 };
      m.lw = m.spawn('flagship', { name: 'Long Winter', noHit: true, kinematic: true });
      m.movers.push({ e: m.lw, place: (mm, e) => { const p = mm.at(mm.station, lwOff); e.pos = p.pos; e.vel = p.vel; e.q = mm._frameQ(mm.station); } }); m.movers[m.movers.length - 1].place(m, m.lw);
      if (s.cruiserAlly) { const h = m.halcyon = m.spawn('cruiser', { name: 'Halcyon', noHit: true, kinematic: true }); const off = { along: -3300, across: 1500, up: 250 };
        m.movers.push({ e: h, place: (mm, e) => { const a = mm.arks[0], p = mm.at(a, off); e.pos = p.pos; e.vel = a.vel.slice(); e.q = mm._frameQ(mm.station); } }); m.movers[m.movers.length - 1].place(m, h); }
      m.pods = []; m.tender = [];
    },
    steps: m => {
      const s = m.story, carry = s.haleDeal === 'carry', stay = () => m.out.hold === 'stay';
      return [
        reach('Bring the Windward to her station beside Ark One', () => m.arks[0], { standoff: 2600, range: 1700 }),
        later(() => { if (!carry) return skip();
          for (let i = 0; i < 4; i++) m.pods.push(m.spawn('pod', { name: 'Camp pod ' + (i + 1), people: 775, w: [0, 0, 0] }, m.at(m.lw, { across: 260 + i * 70, up: 60 - i * 50, along: -80 + i * 60 })));
          m.say(HALE, 'Pods are away from the Long Winter. Three thousand one hundred. They are yours now, Captain.', 'raider');
          return launch('Launch in a tug (L)', 'tug'); }),
        later(() => carry ? grab('Bring Hale\'s people across to the Windward', () => m.pods, { capacity: 2 }) : skip()),
        later(() => carry ? land('Land aboard the Windward') : skip()),
        choice('hold', DIR, 'Captain, Marsh, on your channel only. A tender left Terminal One at dawn with the pad crews of Kourou and Canaveral: two hundred and twelve people who stayed on the ground to launch everyone else. Her drive is failing. She will reach the yard twenty minutes after the burn. The arks cannot wait; they have fuel for one attempt. A carrier could. A carrier that waited might catch the fleet, if her drives held. I will not order it. I am telling you she is out there.', [
          { key: 'stay', label: 'The Windward will wait for them. Go. We will catch you up.', set: { waited: true },
            then(mm) { mm.fleetGo = true; mm.goalStep = null; mm.holdOff = null; mm.tender.push(mm.spawn('pod', { name: 'Kourou tender', people: 212, w: [0, 0, 0], until: mm.time + 260 }, mm.at(mm.carrier, { along: -5200, up: -1400, across: -1800 }))); },
            reply: [[DIR, 'Thank you. All ships, Marsh: the fleet will burn on time. Windward has leave to follow.', 'radio'], [DECK, 'Mule One is on the rail, Captain. I never liked leaving on time anyway.']] },
          { key: 'go', label: 'The Windward goes with the fleet. I have a hold full of people who are already aboard.', set: { waited: false },
            then(mm) { mm.fleetGo = true; },
            reply: [[DIR, 'Understood. All ships, Marsh: the fleet will burn on time.', 'radio'], [XO, 'I will take the tender\'s channel myself, Captain. Somebody should stay on it with them.']] },
        ]),
        later(() => stay() ? launch('Launch in a tug (L)', 'tug') : skip()),
        later(() => stay() ? grab('Bring the Kourou tender aboard', () => m.tender, { capacity: 1 }) : skip()),
        later(() => stay() ? land('Land aboard the Windward') : skip()),
        escort(() => stay() ? 'Catch the fleet' : 'Leave with the fleet', () => m.arks[0], { secs: 45, range: 8000 }),
        wait('Earth astern', 44, { warp: 1, aim: () => m.arks[0], ref: () => m.arks[0], shipGoal: mm => ({ ...mm.at(mm.arks[0], { along: -2500, across: 900 }) }) }),
      ];
    },
    beats: [
      { t: 3, say: ['Yard control', 'Windward, Yard. This is the last traffic call this office will make. You are clear to your station. It has been a privilege.', 'radio'] },
      { when: m => m.stats.recovered >= 2 && m.story.haleDeal === 'carry' && m.si <= 3, say: [DECK, 'Fifteen hundred aboard and the hangar deck is bunks to the roof. They brought a goat, Captain. I am not going to tell you where it is.'] },
      { when: m => m.fleetGo, after: 3, say: ['Ark One', 'All arks, Ark One. Main drives in three, two, one.', 'radio'] },
      { when: m => m.tender.length && m.tender[0].delivered, say: ['Kourou tender', 'Windward, we are aboard. Two hundred and twelve. We turned the lights off down there, Captain. We did not think anyone would leave one on for us.', 'radio'] },
      { when: m => m.tender.length && m.tender[0].lostToTime, say: [XO, 'The tender\'s drive has gone, Captain. She is falling back toward the Moon. We cannot reach her and make the fleet.', 'alert'] },
      { when: m => m.si === 9, after: 1, say: [DIR, 'All ships, this is Marsh. The fleet is under way. We built for two million at this yard, one of many across System 1, and we carry more than anyone on the UNJSC believed we would in 2090.', 'radio'] },
      { when: m => m.si === 9, after: 9, say: [SCI, 'The Interloper is forty times the Sun\'s distance out and still leaving. It never knew we were here. I have decided to stop taking that personally.', 'radio'] },
      { when: m => m.si === 9, after: 17, say: m => m.story.haleDeal === 'hull' ? [HALE, 'Windward, Kestrel. Hale. We are in the line, astern of Ark Seven, three thousand one hundred. Nobody has told us to leave it. I was a harbour pilot, Captain. I know a ship that was brought in when I see one.', 'raider']
        : m.story.haleDeal === 'carry' ? [HALE, 'Windward, Long Winter. I am turning back for the ice; there are some who would not come. Look after mine. You said you would, and you did.', 'raider']
          : [HALE, 'Windward, Long Winter. We watched you go. Three thousand one hundred of us. I do not hate you, Captain. I wanted you to know that somebody was here to see it.', 'raider'] },
      { when: m => m.si === 9, after: 26, say: m => m.story.brotherSaved ? [TAC, 'My brother is flying Ark Two\'s number three tender. He just signalled. It was rude. We are going to be fine, Captain.'] : [TAC, 'Board is clear, Captain. No contacts. For the first time since I came aboard, nothing at all.'] },
      { when: m => m.si === 9, after: 34, say: m => m.story.crewKnows === false ? [XO, 'Course is laid in. Earth is astern. Captain: the crew never did hear it from you, what the list was. They worked it out. They flew anyway. I thought you should know that before we lose sight of it.']
        : [XO, 'Course is laid in. Earth is astern. You told this crew the truth in ninety, Captain, when it would have been easier not to. They have flown on it ever since. So have I.'] },
    ],
    panel: m => m.tender.length && !m.tender[0].delivered && m.tender[0].alive ? rows('KOUROU TENDER', '212 aboard', [{ name: 'DRIVE', frac: Math.max(0, (m.tender[0].until - m.time) / 260), text: Math.max(0, Math.round(m.tender[0].until - m.time)) + ' s', bad: m.tender[0].until - m.time < 60 }])
      : m.pods.length && m.si <= 3 ? rows('HALE\'S PEOPLE', '3,100', [{ name: 'ABOARD', frac: m.pods.filter(p => p.delivered).length / 4, text: fmt(m.pods.filter(p => p.delivered).length * 775) }])
        : m.fleetGo ? rows('THE FLEET', '', [{ name: 'UNDER WAY', frac: Math.min(1, m.arks[0].spd / 60), text: Math.round(m.arks[0].spd) + ' m/s' }]) : null,
    debrief: (m, r) => ({ title: 'Earth astern', text: 'The fleet burned at noon on the tenth of August 2097 and the Windward went with it'
      + (m.out.hold === 'stay' ? (m.tender[0] && m.tender[0].delivered ? ', twenty minutes late, with the pad crews of Kourou and Canaveral in her hangar. ' : ', twenty minutes late. The tender\'s drive failed before the tug could reach her. Two hundred and twelve people who had launched everyone else did not come. ') : '. Okafor stayed on the tender\'s channel until it went quiet. ')
      + (m.pods.length ? `${fmt(m.pods.filter(p => p.delivered).length * 775)} of Hale's people are in the hold, on nobody's list but yours. ` : '')
      + 'Behind the ship the Earth is white from the poles to the tropics, with a band of blue round the middle that Rao says will last another forty years. Ahead there is a great deal of dark. The log is yours to close, Captain.' }),
    result: (m, r) => { const pods = m.pods.filter(p => p.delivered).length * 775, tend = m.tender[0] && m.tender[0].delivered ? 212 : 0, lostT = m.tender[0] && !m.tender[0].delivered ? 212 : 0;
      return { success: true, saved: pods + tend, lost: lostT, set: { departed: true, tender: m.out.hold === 'stay' ? (tend ? 'saved' : 'lost') : 'left' },
        lines: [['Departure', m.out.hold === 'stay' ? 'followed the fleet' : 'on time'], ['Pad crews', tend ? '212 aboard' : m.out.hold === 'stay' ? 'lost' : 'left behind'], ...(m.pods.length ? [['Hale\'s people', fmt(pods) + ' aboard']] : [])] }; },
  },
];
