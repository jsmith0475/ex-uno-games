// Act 3, "The Lifts" (2095 to 2097). The ice is at the Carolinas; drop-ships bring people up to terminals in orbit, and
// the people left behind come for the seats. Names, dates and numbers are placeholders invented for this fan game.
import { reach, launch, land, clear, wait, beat, scan, grab, dock, choice, later, storm, escort } from '../sim/mission.js';
import { liftConvoy } from './lifts.js';
import { XO, TAC, DECK, SCI, DIR, VARGA, HALE, SORENSEN } from './cast.js';
import { add, sub, scale, len } from '../physics/vec.js';

const fmt = n => n.toLocaleString('en-US');
const rows = (head, right, list) => ({ head, right, rows: list });
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const skip = () => beat(() => {});
const warm = s => s.saved_riggers !== false;
/** Hale has somewhere to take his people, so his ships are not the ones shooting. */
const truce = s => s.haleDeal === 'hull' || s.haleDeal === 'carry';
const JACKALS = ['Jackal One', 'Jackal Two', 'Jackal Three', 'Jackal Four', 'Jackal Five', 'Jackal Six'];
/** Keep a big ship at a set place beside whatever `who(m)` gives (the station if nothing), moving over gently when that changes. */
function post(m, e, off, who = null) {
  const place = (mm, en, dt) => { const a = (who && who(mm)) || mm.station;
    if (en.anchor !== a) { en.rel = en.anchor ? sub(en.pos, a.pos) : null; en.anchor = a; }
    const f = mm.frame(mm.station), want = add(add(scale(f.along, off.along || 0), scale(f.up, off.up || 0)), scale(f.across, off.across || 0));
    if (!en.rel) en.rel = want; else { const d = sub(want, en.rel), L = len(d), stepMax = 90 * dt; en.rel = L <= stepMax ? want : add(en.rel, scale(d, stepMax / L)); }
    const p = add(a.pos, en.rel); en.vel = dt > 0 && en.placed ? scale(sub(p, en.pos), 1 / dt) : a.vel.slice(); en.pos = p; en.placed = true; en.q = mm._frameQ(mm.station); };
  e.kinematic = true; m.movers.push({ e, place }); place(m, e, 0); return e; }
/** The cruiser Halcyon flying with the drop-ships, if her captain was given what she asked. */
function halcyon(m, always = false) { if (!always && !m.story.cruiserAlly) return null;
  return (m.cruiser = post(m, m.ally('cruiser', { name: 'Halcyon', noHit: true }), { along: -900, up: 700, across: 1300 }, mm => mm.convoy && mm.convoy.flying()[0])); }
const lifterRows = C => C.lifters.map(l => ({ name: l.short.toUpperCase(), frac: l.hull / l.spec.hull, text: l.alive ? (l.docked ? 'aboard' : String(l.people)) : 'lost', lost: !l.alive, bad: l.hull < l.spec.hull * 0.35 }));
const liftResult = (m, r, extra = []) => { const C = m.convoy, all = C.lifters.reduce((n, l) => n + l.people, 0), saved = C.safe();
  return { success: saved > 0, saved, lost: all - saved, lines: [['People aboard', fmt(saved)], ['Drop-ships lost', String(C.lifters.filter(l => !l.alive).length)], ...extra] }; };

export const ACT3 = [
  // ------------------------------------------------------------------------------------------------ 15
  {
    id: 'a3-first-lift', act: 3, n: 15, title: 'First Lift', date: '2095-03-14T10:52:00',
    place: { lat: 35.2, lon: -75.5, alt: 420e3, heading: 49.5, lead: 270, site: { name: 'Lift Site 7, Hatteras Ice Shelf', lat: 35.2, lon: -75.5 } },
    station: { name: 'Terminal Seven', spec: 'station' }, start: { behind: 30e3 },
    where: 'Low Earth orbit, 420 km · 14 March 2095',
    intro: [
      [XO, 'The ice reached the Carolinas over the winter. Lift Site 7 at Hatteras has perhaps two seasons left before the shelf closes over it.'],
      [TAC, 'Three drop-ships on the pad, eight hundred each. And the people outside the fence have ships of their own now. Scrap, but they fly.'],
    ],
    brief: ['Three GEM drop-ships, Heron, Ibis and Egret, have left Lift Site 7 at Hatteras with 800 people each. They reach Terminal Seven in eight minutes.',
      'Bring the Windward to the terminal, thirty kilometres ahead on your orbit. If raiders come for the drop-ships, launch in an interceptor and drive them off. A raider that is badly hit will break away; you do not have to destroy anyone.',
      'See the drop-ships on to the docking arms, then land back in your own hangar.'],
    setup(m) { m.convoy = liftConvoy(m, { names: ['Heron', 'Ibis', 'Egret'], site: m.sc.place.site }); },
    steps: m => {
      const C = m.convoy, over = () => C.tau() <= 0 || !C.flying().length;
      return [
        reach('Bring the Windward to Terminal Seven', () => m.station, { standoff: 3000, giveUp: mm => mm.time >= 170 }),
        beat(mm => { mm.wave = mm.raid(2, { from: 26e3, near: C.flying()[0] }); mm.say(TAC, 'Contacts! Two drives climbing out of the south, no transponders. Scrap hulls. They are going for the drop-ships.', 'alert'); }),
        launch('Launch in an interceptor (L)', 'interceptor', { skipIf: over }),
        clear('Drive off both raiders', mm => mm.wave, { until: mm => C.tau() < 16 || !C.flying().length }),
        wait('See the drop-ships dock', over, { warp: 4, ref: () => C.flying()[0], aim: () => C.flying()[0],
          end(mm) { const n = C.lifters.filter(l => l.alive).length;
            mm.say('Terminal Seven', n === 3 ? `Heron, Ibis, Egret: hard dock. ${fmt(n * 800)} people aboard. Thank you, Windward.` : n ? `Hard dock. ${fmt(n * 800)} people aboard. We should have had ${fmt(2400)}.` : 'No drop-ships on the arms. Nobody came up.', 'radio'); } }),
        land('Land aboard the Windward'),
      ];
    },
    beats: [
      { t: 0.5, say: [XO, 'Captain on the bridge. Terminal Seven is thirty kilometres ahead on our orbit. Three drop-ships are off the ice at Hatteras with two thousand four hundred people.'] },
      { t: 9, say: [XO, 'Take us in. Point at the terminal and burn, then flip and brake. Or give the word and the helm will fly it.'] },
      { t: 55, say: ['Terminal Seven', 'Windward, Terminal Seven. Arms are open and we are counting drop-ships. Good to have a carrier up here.', 'radio'] },
      { t: 177, when: m => m.time > 177 && m.playerCraft === 'carrier', say: [XO, 'Flight deck is ready, Captain. Kite One is yours. The helm will keep the ship.'] },
      { when: m => m.wave && m.wave.every(r => r.beaten), say: [TAC, 'Both contacts are running for the dark. The convoy is clear.'] },
      { when: m => m.si === 5 && m.playerCraft === 'fighter', say: [XO, 'Bring her home, Captain. The port bay is lit.'] },
    ],
    onHail: m => m.say('Unknown ship', 'Drop-ship convoy, cut your drives. There are four thousand of us on the ice and nobody sent a ship for us.', 'raider'),
    onBreakOff: m => m.say('Unknown ship', m.drivenOff === 1 ? 'Drive is hit. Breaking off. You cannot carry everyone, Captain. Remember us.' : 'Enough. Enough! We are leaving.', 'raider'),
    onLost: (m, e) => { if (e.kind === 'lifter') m.say('Terminal Seven', `We have lost ${e.short}. Eight hundred people.`, 'radio'); },
    panel: m => (m.time > 20 ? m.convoy.panel() : null),
    lose: m => null,
    debrief: (m, r) => r.saved === 2400 ? { title: 'Safe aboard', text: 'Every drop-ship is on the arms. Two thousand four hundred people who were on the ice this morning are in orbit tonight. The raiders said there were four thousand of them out there. Nobody has sent a ship for them.' }
      : r.saved > 0 ? { title: 'Safe aboard', text: `${fmt(r.saved)} people are aboard the terminal. ${fmt(2400 - r.saved)} did not come up. The raiders said there were four thousand of them on the ice.` }
        : { title: 'Lost', text: 'No drop-ship reached the terminal. Two thousand four hundred people did not come up.' },
    result: (m, r) => { const saved = m.convoy.safe(), lost = m.convoy.lifters.filter(l => !l.alive).length;
      return { success: saved > 0, saved, lost: 2400 - saved, of: 2400, liftersLost: lost,
        lines: [['People aboard', fmt(saved)], ['Drop-ships lost', String(lost)], ['Raiders driven off', r.drivenOff + ' / 2'], ['Interceptors lost', String(r.fightersLost)]] }; },
  },
  // ------------------------------------------------------------------------------------------------ 16
  {
    id: 'a3-the-long-way-up', act: 3, n: 16, title: 'The Long Way Up', date: '2095-06-21T05:40:00',
    place: { lat: 33.9, lon: -78, alt: 420e3, heading: 52, site: { name: 'Lift Site 9, Cape Fear', lat: 33.9, lon: -78 } },
    station: { name: 'Terminal Nine', spec: 'station' }, start: { behind: 4200, up: 500 },
    where: 'Above Cape Fear · 21 June 2095',
    intro: s => [
      [XO, 'Lift Site 9 has drop-ships and people and no pilots. Three of the rota are down with frostbite and one walked out of the fence and did not come back.'],
      [DECK, 'So the UNJSC has asked the fleet for anyone rated on a gravity drive. That is you, Captain. I looked it up. You have forty hours on type, all of them before the war.'],
      s.overloaded ? [XO, 'Drop-ship Osprey, eight hundred seats. After the Gulf, the pads weigh every drop-ship twice. They will be watching your count.']
        : [XO, 'Drop-ship Osprey, eight hundred seats. The autopilot dropped out at the top of the climb, so the last forty kilometres are by hand.'],
    ],
    brief: ['You are at the controls of Drop-ship Osprey, forty kilometres under Terminal Nine with eight hundred people aboard and no autopilot.',
      'Climb to the terminal, then bring her gently on to the docking arm underneath it and hold her there until the arm closes.',
      'A drop-ship is slow to turn and slow to stop. Start braking early. Her loadmaster has something to tell you on the way up.'],
    setup(m) { m.osprey = m.pilot('lifterHelm', 'Drop-ship Osprey', m.at(m.station, { up: -41e3, along: -15e3 })); m.docked = false; },
    steps: m => {
      const arm = () => m.at(m.station, { up: -330 });
      return [
        wait('Stand by', 7, { warp: 1, silent: true }),
        choice('stow', 'Loadmaster Adeyemi', 'Captain, loadmaster. The scale says eight hundred and forty. Forty people climbed the gear legs as we lifted and they are in the drive bay now, no seats, no straps, two of them children. Terminal rule is plain: anyone not on the list is held on the arm and sent back down in the next empty drop-ship. I have not called it in yet.', [
          { key: 'hide', label: 'Eight hundred, loadmaster. Your scale wants checking.', set: { stowaways: true },
            reply: [['Loadmaster Adeyemi', 'Eight hundred. Yes, Captain. It has been reading high all week.', 'radio']] },
          { key: 'report', label: 'Call it in. If the count is a lie, every lift after this one is searched.', set: { stowaways: false },
            reply: [['Loadmaster Adeyemi', 'Calling it in. I will go down and sit with them until the arm.', 'radio']] },
        ]),
        wait('Climb to Terminal Nine', mm => Math.hypot(...[0, 1, 2].map(i => arm().pos[i] - mm.osprey.pos[i])) < 5000, { warp: 2, aim: () => m.station, ref: () => m.station,
          craftGoal: () => ({ ...arm(), vmax: 850, standoff: 2600 }), hint: (mm, k) => `Point at the terminal · ${k('W')} speed up · ${k('X')} stop · start slowing ten kilometres out · ${k('H')} helm` }),
        dock('Bring Osprey on to the docking arm under the terminal', () => m.station, { port: [0, -330, 0], range: 70, speed: 9, secs: 3, label: 'DOCKING ARM', deadline: () => 620,
          onDone(mm, ok) { if (!ok) { mm.say('Terminal Nine', 'Osprey, hold where you are. We are sending a tug to bring you in.', 'radio'); return; }
            mm.docked = true; const f = mm.osprey; f.kinematic = true; f.docked = true; mm.movers.push({ e: f, place: (m2, en) => { const p = arm(); en.pos = p.pos; en.vel = p.vel; en.q = m2._frameQ(m2.station); } });
            mm.say('Terminal Nine', 'Osprey, hard dock. Eight hundred coming through the lock. Whoever is flying that: tidy.', 'radio'); } }),
        wait('See them through the lock', 14, { warp: 1 }),
      ];
    },
    beats: [
      { t: 1, say: ['Loadmaster Adeyemi', 'Flight deck, loadmaster. Eight hundred seated and strapped. They are very quiet back here, Captain.', 'radio'] },
      { when: m => m.si === 2, after: 2, say: [XO, 'Osprey, Windward. We have you on the scope, forty kilometres below the terminal. Take your time. Nobody is shooting today.', 'radio'] },
      { when: m => m.si === 2, after: 30, say: ['Loadmaster Adeyemi', 'They are all at the windows. Most of them have never seen the top of the sky. One of the old men is naming the stars for the children and getting them wrong.', 'radio'] },
      { when: m => m.si === 3, after: 1, say: [DECK, 'Easy now, Captain. She weighs what a small town weighs. The arm is under the hub: come up beneath it and stop.', 'radio'] },
      { when: m => m.si === 4, after: 4, say: m => m.out.stow === 'hide' ? ['Loadmaster Adeyemi', 'Eight hundred through the lock, Captain. And some luggage that walked off by itself. I did not see where it went.', 'radio'] : ['Loadmaster Adeyemi', 'Eight hundred through the lock. The forty are on the arm with a guard. One of the children waved at me.', 'radio'] },
      { when: m => m.si === 4, after: 9, say: [XO, 'Come home, Captain. There is a shuttle on the arm for you. The rota says you have Osprey again on Thursday.', 'radio'] },
    ],
    panel: m => rows('DROP-SHIP OSPREY', '', [{ name: 'ABOARD', frac: 1, text: m.out.stow === 'hide' ? '840' : '800' }, { name: 'TO THE ARM', frac: 0, text: m.si >= 2 && !m.docked ? (Math.hypot(...[0, 1, 2].map(i => m.station.pos[i] - m.osprey.pos[i])) / 1000).toFixed(1) + ' km' : m.docked ? 'docked' : '' }]),
    debrief: m => !m.docked ? { title: 'Towed in', text: 'A terminal tug brought Osprey on to the arm an hour late. Eight hundred people sat in the dark under the station and waited for it. Nobody was hurt. The rota has you down for more hours on type.' }
      : { title: m.out.stow === 'hide' ? 'Eight hundred and forty' : 'Eight hundred', text: 'Drop-ship Osprey is on the arm at Terminal Nine and her people are through the lock. '
        + (m.out.stow === 'hide' ? 'Forty more went through with them and were lost in the crowd on the ring. The terminal\'s count and the pad\'s count now disagree by forty, and somebody on the UNJSC has noticed.'
          : 'Forty people who climbed the gear legs at Cape Fear were held on the arm and went back down in the next empty drop-ship. Loadmaster Adeyemi rode down with them.')
        + ' You flew four more lifts that month. The ice is at Savannah.' },
    result: m => ({ success: m.docked, saved: m.docked ? 800 + (m.out.stow === 'hide' ? 40 : 0) : 0, lines: [['People aboard', m.docked ? (m.out.stow === 'hide' ? '840' : '800') : '0'], ['The forty', m.out.stow === 'hide' ? 'not reported' : 'sent back down']] }),
  },
  // ------------------------------------------------------------------------------------------------ 17
  {
    id: 'a3-into-the-ark', act: 3, n: 17, title: 'Into the Ark', date: '2095-09-30T14:00:00',
    place: { primary: 'yard' }, station: { name: 'Ark Yard', spec: 'yard' }, start: { behind: 5600, up: 700, across: -900 },
    where: 'The Ark Yard · 30 September 2095',
    intro: s => [
      [XO, s.yardPace === 'fast' ? 'Nine arks finished and a tenth in the cradle. Varga\'s double shifts built them, and filled a wall in the yard chapel with names.' : 'Seven arks finished and an eighth in the cradle. Slower than the UNJSC wanted. Nobody has died building them since the keel of Ark One.'],
      [XO, 'We have two thousand four hundred people in the hold from the terminals, Captain. The first passengers Ark One has ever had. Four pods of six hundred.'],
      s.riggersListed ? [VARGA, 'Windward, Yard. Ark One\'s boarding officer is one of mine. Ana Varga. Yes. Be polite, she takes after her mother.', 'radio']
        : [VARGA, 'Windward, Yard. Ark One is ready for passengers. The UNJSC has sent a boarding officer out from Earth. He has a list. He is very proud of it.', 'radio'],
    ],
    brief: ['The Windward is carrying 2,400 people from the terminals to Ark One, the first passengers she has ever had.',
      'Bring the ship alongside Ark One, then fly a tug and take the four passenger pods across to her boarding ring, two at a time.',
      'Her boarding officer has a question about the berths before the first pod goes over.'],
    setup(m) {
      m.station.stage = 3;
      m.ark = post(m, m.spawn('ark', { name: 'Ark One', noHit: true }), { along: 3200, across: 1500, up: 300 });
      m.pods = [];
    },
    steps: m => {
      const officer = m.story.riggersListed ? 'Ana Varga' : 'Boarding Officer Pryce';
      return [
        reach('Bring the Windward alongside Ark One', () => m.ark, { standoff: 2400, range: 1600 }),
        choice('berths', officer, m.story.riggersListed
          ? 'Captain. Ana Varga, boarding. The list berths people by trade, not by family, so the ark has the right hands on every deck. In your four pods I have a hundred and twelve families it splits between Ark One and arks that are not built yet. I can berth them together. It leaves three hundred berths on this ship out of balance until somebody signs for it. I know what my father would say. I am asking you.'
          : 'Captain. Pryce, boarding. For your information only: the list berths by trade, not by family. A hundred and twelve families in your pods are split between Ark One and later arks. Some of them are objecting at the hatch. I can berth them together, but it puts three hundred berths out of balance and I will need a captain\'s signature that it was not my idea.', [
          { key: 'together', label: 'Berth the families together. I will sign for it.', set: { familiesTogether: true },
            reply: [[officer, m.story.riggersListed ? 'Together. I will tell them at the hatch myself. Thank you, Captain.' : 'Together. Sign here. And here. On your head be it.', 'radio']] },
          { key: 'list', label: 'Berth them as the list says. The ark has to work before it can be kind.', set: { familiesTogether: false },
            reply: [[officer, m.story.riggersListed ? 'As the list says. I will tell them at the hatch myself. They will want a name to be angry at. I will give them mine.' : 'As the list says. Very good. I will have the marshals at the hatch.', 'radio']] },
        ]),
        beat(mm => { for (let i = 0; i < 4; i++) mm.pods.push(mm.spawn('pod', { name: 'Passenger pod ' + (i + 1), people: 600, w: [0, 0, 0] }, mm.at(mm.carrier, { across: -420 - i * 90, up: 120 - i * 80, along: 100 - i * 120 }))); }),
        launch('Launch in a tug (L)', 'tug'),
        grab('Take the four passenger pods to Ark One\'s boarding ring', () => m.pods, { capacity: 2, to: () => m.ark, range: 520, toName: 'Ark One\'s boarding ring' }),
        land('Land aboard the Windward'),
      ];
    },
    beats: [
      { t: 2, say: ['Yard control', 'Windward, Yard. Ark One is off the cradle and holding three kilometres out. Mind the plating crews on Ark Eight as you pass.', 'radio'] },
      { when: m => m.stats.recovered >= 2, say: m => [DECK, 'Twelve hundred across. I watched them go through the ring on the long lens. A lot of them stop in the hatch and look back at us. I do not know why that gets me.'] },
      { when: m => m.stats.recovered >= 4, say: m => m.out.berths === 'together' ? ['Ark One', 'Windward, Ark One. Two thousand four hundred aboard and berthed. Deck nine sounds like a wedding.', 'radio'] : ['Ark One', 'Windward, Ark One. Two thousand four hundred aboard and berthed as listed. It is very quiet on deck nine.', 'radio'] },
    ],
    panel: m => m.si >= 3 ? rows('ARK ONE', '40,000 berths', [{ name: 'BOARDED', frac: (m.stats.recovered || 0) / 4, text: fmt((m.stats.recovered || 0) * 600) }]) : null,
    debrief: m => ({ title: 'The first passengers', text: `${fmt((m.stats.recovered || 0) * 600)} people are aboard Ark One, the first she has carried. `
      + (m.out.berths === 'together' ? 'A hundred and twelve families were berthed together on deck nine against the list. The UNJSC\'s reply ran to four pages. Okafor read you the first line and binned the rest.'
        : 'They were berthed as the list said. A hundred and twelve families now live on two ships, one of which does not exist yet. The marshals were not needed. People are tired.')
      + ' Thirty-nine thousand berths are still empty on this one ship, and there are twenty-two months left to fill them all.' }),
    result: m => ({ success: (m.stats.recovered || 0) > 0, saved: (m.stats.recovered || 0) * 600, lines: [['Boarded', fmt((m.stats.recovered || 0) * 600)], ['The families', m.out.berths === 'together' ? 'berthed together' : 'berthed as listed']] }),
  },
  // ------------------------------------------------------------------------------------------------ 18
  {
    id: 'a3-a-flag-nobody-flies', act: 3, n: 18, title: 'A Flag Nobody Flies', date: '2095-12-12T16:30:00',
    place: { lat: 35.2, lon: -75.5, alt: 420e3, heading: 49.5, lead: 250, site: { name: 'Lift Site 7, Hatteras Ice Shelf', lat: 35.2, lon: -75.5 } },
    station: { name: 'Terminal Seven', spec: 'station' }, start: { behind: 16e3 },
    where: 'Low Earth orbit, 420 km · 12 December 2095',
    intro: s => [
      [TAC, 'A warship, Captain. A real one. She came round the limb with her transponder on: the cruiser Halcyon, Royal Space Navy. Her command went quiet in the first year of the Apex War, and no order has reached her since.'],
      [XO, 'Her captain is Ilse Sorensen. She took Halcyon dark rather than lose her when the fighting reached Earth\'s sky, and has kept three hundred crew alive in a parking orbit ever since. Nobody knew how.'],
      [TAC, 'Hatteras has three drop-ships on the pad, and I have four drives climbing from the south that are not drop-ships. She has picked her moment.'],
    ],
    brief: ['Three drop-ships are climbing from Hatteras to Terminal Seven, and four raiders are climbing after them.',
      'The old cruiser Halcyon is sitting in the lift corridor beside them. Her captain wants to talk before anyone fires.',
      'Then bring the Windward to the terminal, launch in an interceptor, and see the drop-ships on to the arms.'],
    setup(m) { m.convoy = liftConvoy(m, { names: ['Heron', 'Ibis', 'Egret'], site: m.sc.place.site, preroll: 250 });
      m.halcyon = halcyon(m, true); m.halcyon.idle = true; m.cruiser = null; },
    steps: m => {
      const C = m.convoy, over = () => C.tau() <= 0 || !C.flying().length;
      return [
        wait('Stand by', 7, { warp: 1, silent: true }),
        choice('cruiser', SORENSEN, 'Windward, Halcyon. Sorensen. I will be brief. I have eight turrets, a reactor good for thirty years, and a chain of command gone silent. You have a list and one carrier. My crew\'s families are under the ice at Norfolk: eleven hundred people, on no list. Put them on yours, and Halcyon flies escort for every lift until the fleet leaves. That is the whole of it.', [
          { key: 'accept', label: 'Eleven hundred names. Done. Take station on the drop-ships.', set: { cruiserAlly: true }, then(mm) { mm.halcyon.idle = false; mm.cruiser = mm.halcyon; },
            reply: [[SORENSEN, 'Then Halcyon is yours until the tenth of August. Guns free. Helm, close up on the lead drop-ship.', 'radio'], [XO, 'I will draft the note to the UNJSC, Captain. I will use short words.']] },
          { key: 'refuse', label: 'Seats are not mine to trade for guns, Captain. Not even yours.', set: { cruiserAlly: false },
            reply: [[SORENSEN, 'An honest answer. I have not had one of those in a long time. Halcyon will hold her fire and watch. Call if the price changes.', 'radio'], [TAC, 'Four contacts still climbing, Captain. It is just us.', 'alert']] },
        ]),
        reach('Bring the Windward to Terminal Seven', () => m.station, { standoff: 3000, giveUp: mm => mm.time >= 150 }),
        beat(mm => { mm.wave = mm.raid(4, { from: 24e3, near: C.flying()[0] }); mm.say(TAC, 'Here they come. Four drives, no transponders, straight for the drop-ships.', 'alert'); }),
        launch('Launch in an interceptor (L)', 'interceptor', { skipIf: over }),
        clear('Drive off the four raiders', mm => mm.wave, { until: mm => C.tau() < 14 || !C.flying().length }),
        wait('See the drop-ships dock', over, { warp: 4, ref: () => C.flying()[0], aim: () => C.flying()[0] }),
        land('Land aboard the Windward'),
      ];
    },
    beats: [
      { when: m => m.si === 5 && m.out.cruiser === 'accept', after: 6, say: [SORENSEN, 'Turrets, pick your targets. Remember what they are flying. Aim for the drives.', 'radio'] },
      { when: m => m.si === 5 && m.out.cruiser === 'refuse', after: 14, say: [SORENSEN, 'Windward, I can see your drop-ships from here. I am not going to say anything else.', 'radio'] },
      { when: m => m.wave && m.wave.every(r => r.beaten || !r.alive), say: [TAC, 'All four are running. The convoy is clear.'] },
      { when: m => m.si === 6 && !m.convoy.flying().length, say: m => ['Terminal Seven', m.convoy.safe() === 2400 ? 'Heron, Ibis, Egret: hard dock. Two thousand four hundred.' : `Hard dock. ${fmt(m.convoy.safe())} aboard.`, 'radio'] },
    ],
    onHail: m => m.say('Unknown ship', 'That is a navy cruiser. Whose navy? Never mind. Drop-ships, cut your drives.', 'raider'),
    onBreakOff: m => m.say('Unknown ship', ['Hit. Pulling out.', 'Drive is gone. Breaking off.', 'We cannot fight a cruiser. Leaving.', 'Enough.'][Math.min(3, m.drivenOff - 1)], 'raider'),
    onLost: (m, e) => { if (e.kind === 'lifter') m.say('Terminal Seven', `We have lost ${e.short}. Eight hundred people.`, 'alert'); },
    panel: m => (m.si >= 2 ? m.convoy.panel() : null),
    debrief: (m, r) => ({ title: m.out.cruiser === 'accept' ? 'Halcyon' : 'One carrier',
      text: `${fmt(r.saved)} people reached Terminal Seven` + (r.lost ? `; ${fmt(r.lost)} did not. ` : '. ')
        + (m.out.cruiser === 'accept' ? 'The cruiser Halcyon is on the fleet list tonight for the first time since she went dark, and eleven hundred names from Norfolk are on the passenger list. The UNJSC has asked by what authority. Sorensen sent them her commission, countersigned by a command she has not heard from in a year.'
          : 'The cruiser Halcyon flew beside the drop-ships the whole way up and did not fire a shot. Afterwards she turned back toward her parking orbit. Eleven hundred people at Norfolk are still on no list.') }),
    result: (m, r) => liftResult(m, r, [['Raiders driven off', r.drivenOff + ' / 4'], ['Halcyon', m.out.cruiser === 'accept' ? 'flying escort' : 'stood off']]),
  },
  // ------------------------------------------------------------------------------------------------ 19
  {
    id: 'a3-requisition', act: 3, n: 19, title: 'Requisition', date: '2096-03-03T09:15:00',
    place: { lat: -8, lon: -34.5, alt: 430e3, heading: 70 },
    station: { name: 'Marguerite', spec: 'hauler' }, start: { behind: 19e3, up: 800 },
    where: 'Low Earth orbit, above the Atlantic · 3 March 2096',
    intro: s => [
      [TAC, 'She came up from a harbour town in the south that was never given a lift site. They built her themselves: tank sections, shipping boxes, and one gravity drive out of a crashed drop-ship. They call her Marguerite. Six hundred people.'],
      [DIR, 'Captain, Marsh. That drive is one of the few spaceworthy gravity drives left on Earth, and Ark Twelve is sitting in the cradle without one. Ark Twelve is forty thousand berths. You will requisition the ship. Her people will be put down at a terminal and held for the list.', 'radio'],
      s.crewKnows === false ? [XO, 'Held for the list. The deck crew will ask what that means, Captain, and I notice we still have not told them what the list is.']
        : [XO, 'Held for the list. The crew know what that means, Captain. They have known since the day you told them. They will fly it if you order it. They will also watch how you do.'],
    ],
    brief: ['A home-built hauler, Marguerite, has reached orbit with 600 people and no berth on any ark. The UNJSC wants her gravity drive.',
      'Bring the Windward up to her, launch in an interceptor, and read her drive and her hull at close range.',
      'Others have seen her too. And then the order is yours to carry out, or not.'],
    setup(m) { m.station.noHit = false; m.station.prey = true; m.station.noKill = true; m.station.hull = 900; m.kept = true; },
    steps: m => [
      reach('Bring the Windward up to Marguerite', () => m.station, { standoff: 3200 }),
      launch('Launch in an interceptor (L)'),
      scan('Read Marguerite\'s drive and hull', () => [m.station], { range: 1000, secs: 6 }),
      clear('Drive the scavengers off Marguerite', mm => { mm.say(TAC, 'Two drives lighting up astern of her, Captain. Not Hale\'s people. Scavengers. They want what the UNJSC wants.', 'alert'); return (mm.wave = mm.raid(2, { from: 15e3, near: mm.station, names: JACKALS })); }),
      choice('hauler', 'Marguerite', 'Windward ship, this is Marguerite. My name is Inês Duarte. I taught school. I am told I am the captain. We saw you read our drive, and we know what it is worth to you, and we have nothing to stop you with. I only want to hear you say it yourself. What happens to us now?', [
        { key: 'seize', label: 'I am ordered to take your ship. Your people will be held at a terminal for the list.', set: { requisition: 'seize' },
          reply: [['Marguerite', 'Held for the list. Yes. We know that list. Come and take her, then. The children are in the forward boxes; mind the lock.', 'radio'], [XO, 'Boarding party is in your pod, Captain. Hold at her forward lock and they will go across.']] },
        { key: 'yard', label: 'Follow me to the Ark Yard. The yard needs six hundred pairs of hands, and I need your drive.', set: { requisition: 'yard' },
          reply: [['Marguerite', 'Hands. We have those. We built this, did we not? Lead on, Windward.', 'radio'], [XO, 'The UNJSC asked for a drive and it is getting one, Captain. It did not say what the drive would be attached to.']] },
        { key: 'free', label: 'I read your drive and found nothing worth the trip. Go where you were going.', set: { requisition: 'free' },
          reply: [['Marguerite', 'Nothing worth the trip. I see. Thank you, Captain. We were going to the people on the ice. A man called Hale says he keeps a light on.', 'radio'], [XO, 'I will log the reading as inconclusive. Ark Twelve stays in the cradle.']] },
      ]),
      later(() => m.out.hauler === 'seize' ? dock('Hold at Marguerite\'s forward lock while the boarding party crosses', () => m.station, { port: [0, 0, -105], range: 60, speed: 10, secs: 4, label: 'BOARDING' }) : skip()),
      land('Land aboard the Windward'),
    ],
    beats: [
      { t: 3, say: [TAC, 'She is nineteen kilometres ahead, Captain. Her drive flickers. I do not think she could run if she wanted to.'] },
      { when: m => m.stats.scanned === 1, say: [SCI, 'It is a real drive, Captain, a good one. The hull round it is a miracle of bad welding. I would not cross a harbour in it. They crossed four hundred kilometres of sky.', 'radio'] },
      { when: m => m.wave && m.wave.every(r => r.beaten || !r.alive), say: [TAC, 'Scavengers are running. Marguerite is still in one piece. More or less as she was.'] },
    ],
    onHail: m => m.say('Unknown ship', 'Carrier, stand aside. That drive is salvage and we saw it first.', 'raider'),
    onBreakOff: m => m.say('Unknown ship', m.drivenOff === 1 ? 'Not worth it. Pulling out.' : 'Keep it, then. Keep it!', 'raider'),
    panel: m => rows('MARGUERITE', '600 aboard', [{ name: 'HULL', frac: Math.max(0, m.station.hull / 900), text: Math.round(100 * m.station.hull / 900) + '%', bad: m.station.hull < 300 }]),
    debrief: m => ({ title: { seize: 'Held for the list', yard: 'Six hundred pairs of hands', free: 'Inconclusive' }[m.out.hauler] || 'Requisition',
      text: { seize: 'Marguerite\'s drive went into Ark Twelve in April: forty thousand berths that now exist because of it. Her six hundred people were put down at Terminal Four and held for the list. Inês Duarte asked the boarding party to leave the schoolbooks.',
        yard: 'Marguerite followed the Windward to the Ark Yard under her own power. Her drive went into Ark Twelve. Her people went on to Varga\'s rolls as yard labour, which the UNJSC had not asked for and could not find a rule against. They sleep in the cradle shelters and are fed.',
        free: 'The Windward\'s log records a drive reading too poor to act on. Marguerite went on, slowly, toward the ice camps. Ark Twelve is still in the cradle without a drive, and Administrator Marsh has stopped using your first name.' }[m.out.hauler] || '' }),
    result: m => ({ success: true, saved: m.out.hauler === 'yard' ? 600 : 0, set: { ark12: m.out.hauler !== 'free' },
      lines: [['Marguerite', { seize: 'requisitioned', yard: 'brought to the yard', free: 'let go' }[m.out.hauler] || ''], ['Her people', { seize: 'held for the list', yard: '600 on the yard rolls', free: 'gone to the ice camps' }[m.out.hauler] || ''], ['Ark Twelve', m.out.hauler === 'free' ? 'no drive' : 'has her drive']] }),
  },
  // ------------------------------------------------------------------------------------------------ 20
  {
    id: 'a3-the-big-convoy', act: 3, n: 20, title: 'The Big Convoy', date: '2096-06-20T11:10:00',
    place: { lat: 35.2, lon: -75.5, alt: 420e3, heading: 49.5, lead: 250, site: { name: 'Lift Site 7, Hatteras Ice Shelf', lat: 35.2, lon: -75.5 } },
    station: { name: 'Terminal Seven', spec: 'station' }, start: { behind: 14e3 },
    where: 'Low Earth orbit, 420 km · 20 June 2096',
    intro: s => [
      [XO, 'Midsummer, and there is sea ice in the Gulf Stream. The UNJSC has stopped sending drop-ships up half full. Today is three of the stretched ones: a thousand seats each.'],
      s.brotherSaved ? [TAC, 'My brother is flying the lead drop-ship. Mateo. He put in for it the day he could walk again. I am fine, Captain. I would just like it noted that I am fine.']
        : [TAC, 'Three thousand people in one climb. If I were Hale I would not miss it. He will not miss it.'],
      s.gaveBarge ? [XO, 'For what it is worth: since the ice barge, Hale\'s own ships have not fired on a lift the Windward was escorting. Others have. He does not speak for all of them any more.']
        : [XO, 'Hale has had two years to build since the yard. Reyes counts six drives on the ground track. Two groups, the way he did it last time.'],
    ],
    brief: ['Three stretched drop-ships are climbing from Hatteras with a thousand people each: the biggest lift yet.',
      'Bring the Windward to Terminal Seven and launch in an interceptor. The raiders will come in two groups.',
      'Hold them off until the drop-ships are on the arms, then land.'],
    setup(m) { m.convoy = liftConvoy(m, { names: ['Shearwater', 'Petrel', 'Fulmar'], site: m.sc.place.site, preroll: 230, seats: 1000 }); halcyon(m); m.two = !m.story.gaveBarge; },
    steps: m => {
      const C = m.convoy, over = () => C.tau() <= 0 || !C.flying().length;
      return [
        reach('Bring the Windward to Terminal Seven', () => m.station, { standoff: 3000, giveUp: mm => mm.time >= 140 }),
        beat(mm => { mm.wave = mm.raid(3, { from: 24e3, near: C.flying()[0], names: m.story.gaveBarge ? JACKALS : null }); mm.say(TAC, m.story.gaveBarge ? 'Contacts. Three drives, and they are not Hale\'s: wrong hulls, wrong tactics. Somebody new.' : 'Contacts. First group, three drives, coming up under the drop-ships.', 'alert'); }),
        launch('Launch in an interceptor (L)', 'interceptor', { skipIf: over }),
        clear('Drive off the first group', mm => mm.wave, { until: mm => C.tau() < 14 || !C.flying().length }),
        later(() => m.two && !over() ? clear('Drive off the second group', mm => { mm.say(TAC, 'Second group! Three more, from the north this time.', 'alert'); return (mm.wave2 = mm.raid(3, { from: 17e3, near: C.flying()[0], names: ['Raider Four', 'Raider Five', 'Raider Six'] })); }, { until: mm => C.tau() < 14 || !C.flying().length }) : skip()),
        wait('See the drop-ships dock', over, { warp: 4, ref: () => C.flying()[0], aim: () => C.flying()[0] }),
        land('Land aboard the Windward'),
      ];
    },
    beats: [
      { t: 30, say: m => m.story.brotherSaved ? ['Drop-ship Shearwater', 'Windward, Shearwater. Reyes, M., flying. Tell my little brother to stop staring at my hull readout and watch his own board.', 'radio'] : ['Drop-ship Shearwater', 'Windward, Shearwater. Three thousand aboard the convoy and every one of them can feel the drive straining. Glad you are up there.', 'radio'] },
      { when: m => !!m.cruiser && m.si >= 3, after: 3, say: [SORENSEN, 'Halcyon has them. Turrets, drives only.', 'radio'] },
      { when: m => m.wave && m.wave.every(r => r.beaten || !r.alive) && m.si <= 4, say: m => [TAC, m.two ? 'First group is breaking off.' : 'They are running. If Hale had been with them there would have been six.'] },
      { when: m => m.wave2 && m.wave2.every(r => r.beaten || !r.alive), say: [TAC, 'Second group is running. Board is clear.'] },
      { when: m => m.si === 5 && !m.convoy.flying().length, say: m => ['Terminal Seven', m.convoy.safe() === 3000 ? 'Shearwater, Petrel, Fulmar: hard dock. Three thousand. I have never said that number on this channel before.' : `Hard dock. ${fmt(m.convoy.safe())} aboard, of three thousand.`, 'radio'] },
      { when: m => m.si === 6 && m.story.brotherSaved && m.convoy.lifters[0].alive, after: 3, say: [TAC, 'He docked it like he was parking a truck. Sorry, Captain. I will be professional again in a minute.'] },
    ],
    onHail: m => m.say('Unknown ship', m.story.gaveBarge ? 'Three thousand seats. We will have one drop-ship. Just one. Cut your drives.' : 'Drop-ship convoy, this is the people you left. Cut your drives.', 'raider'),
    onBreakOff: m => m.say('Unknown ship', ['Hit. Breaking off.', 'Drive is gone.', 'Falling back.', 'Out. We are out.', 'Cannot hold.', 'Enough!'][Math.min(5, m.drivenOff - 1)], 'raider'),
    onLost: (m, e) => { if (e.kind === 'lifter') m.say('Terminal Seven', `We have lost ${e.short}. A thousand people.`, 'alert'); },
    panel: m => (m.time > 12 ? m.convoy.panel() : null),
    debrief: (m, r) => ({ title: r.saved === 3000 ? 'Three thousand' : r.saved ? 'The big convoy' : 'Lost',
      text: (r.saved === 3000 ? 'All three stretched drop-ships are on the arms: three thousand people in one climb. ' : r.saved ? `${fmt(r.saved)} people reached Terminal Seven. ${fmt(r.lost)} did not. ` : 'No drop-ship reached the terminal. ')
        + (m.story.gaveBarge ? 'The raiders were not Hale\'s. Reyes has started calling them jackals: crews who broke with him when he stopped shooting at the Windward\'s lifts. There are more of them every month.' : 'Hale sent both his groups and lost the use of most of them. He will have fewer ships for the next one, and less reason to hold anything back.')
        + (m.story.brotherSaved && m.convoy.lifters[0].alive ? ' Mateo Reyes has asked for the next lift as well.' : '') }),
    result: (m, r) => liftResult(m, r, [['Raiders driven off', r.drivenOff + ' / ' + (m.two ? 6 : 3)], ['Interceptors lost', String(r.fightersLost)]]),
  },
  // ------------------------------------------------------------------------------------------------ 21
  {
    id: 'a3-the-offer', act: 3, n: 21, title: 'The Offer', date: '2096-10-05T20:00:00',
    place: { lat: 12, lon: -150, alt: 520e3, heading: 75 },
    station: { name: 'Kestrel Ring (wreck)', spec: 'wreck' }, start: { behind: 9000, up: 1200 },
    where: 'The wreck of Kestrel Ring · 5 October 2096',
    intro: s => [
      [TAC, 'It came in clear, Captain, on the old harbour channel. "Hale to Windward. Kestrel Ring, alone, guns cold. I have something to put to you."'],
      [XO, s.raidersAboard ? 'He chose the place where you took Varga\'s people off, and he is the man whose crew you took aboard at the yard. He is telling you he has been paying attention.' : 'He chose the place where this ship first pulled people out of the dark. I do not think that is an accident. I do not know if it is a compliment.'],
      s.firedOnFleeing ? [XO, 'One thing. He knows that a ship of his was destroyed while it was running from you. He has said so, by name, on the open channel. Go carefully.']
        : [DECK, 'Kite One is on the rail with her guns safed. For the record, I safed them with a bit of tape. It comes off.'],
    ],
    brief: ['Tomas Hale has asked to meet at the wreck of Kestrel Ring: you alone, in one interceptor, guns cold.',
      'Bring the Windward within sight of the wreck, launch, and hold alongside his ship, the Long Winter, while he talks.',
      'Not everyone who used to follow him wants this meeting to happen.'],
    setup(m) { m.station.w = [0.004, 0.011, 0.002];
      m.lw = post(m, m.spawn('flagship', { name: 'Long Winter', team: 'remnant', prey: true, noKill: true }), { along: -2600, up: 900, across: -1200 }); },
    steps: m => [
      reach('Bring the Windward within sight of the wreck', () => m.lw, { standoff: 4200, range: 1800 }),
      launch('Launch in an interceptor (L), guns cold'),
      dock('Hold alongside the Long Winter', () => m.lw, { port: [140, 30, 0], range: 70, speed: 10, secs: 5, label: 'HOLDING' }),
      wait('Hear him out', 15, { warp: 1, ref: () => m.lw, aim: () => m.lw, craftGoal: mm => ({ pos: add(mm.lw.pos, scale(mm.frame(mm.lw).across, 160)), vel: mm.lw.vel, face: mm.lw.pos }) }),
      clear('Drive the jackals off the Long Winter', mm => { mm.say(TAC, 'Captain! Three drives lighting up inside the wreck. They were waiting. They are going for his ship, not yours!', 'alert'); return (mm.wave = mm.raid(3, { from: 9000, near: mm.lw, names: JACKALS })); }),
      choice('deal', HALE, (m.story.raidersAboard ? 'You see how it is. Those were mine, last year. ' : 'You see how it is. I held them together for four years and now I hold about half. ')
        + 'I have three thousand one hundred people: eleven hulls up here and the rest in two camps on the ice. They will not live to see what the Interloper left of the sky. I am not asking for your list, Captain. I stopped asking for the list a long time ago. I am asking for a hull. Any hull that will hold air and take a drive. Give them somewhere to go, and I will spend every ship I have left keeping the jackals off your lifts.', [
        { key: 'hull', label: 'There is a hull. The yard laid down a thirteenth keel and has no orders to plate it. I will ask Varga.', set: { haleDeal: 'hull' },
          reply: [[VARGA, warm(m.story) ? (m.story.riggersListed ? 'A thirteenth ark, off the books, for people off the list. My riggers know something about being off the list, Captain, and about who put them on it. We will plate her on our own time.' : 'For people off the list. Hm. You would not sign for mine, Captain. But I know what it is to stand where Hale stands. We will plate her. Not for you.')
            : 'You are asking me, Captain? After Kestrel? ... No. I am not doing it for you. Send me their welders. I will plate her for them.', 'radio'],
            [HALE, 'A hull. Then we have an agreement, Windward. I did not expect to say that to one of you.', 'raider']] },
        { key: 'carry', label: 'I have no hull to give. I have a hold. On the last day the Windward comes for your people herself.', set: { haleDeal: 'carry' },
          reply: [[XO, 'Three thousand one hundred in a hold built for two thousand four hundred. They will have to stand in shifts, Captain. We will make it work. Somehow we will.'],
            [HALE, 'Your own ship. Then it is your word, and not a UNJSC\'s. I will take your word, Captain. I am surprised to find I can.', 'raider']] },
        { key: 'none', label: 'Every hull and every seat is spoken for, twice over. I cannot give you what I do not have.', set: { haleDeal: 'none' },
          reply: [[HALE, 'No. I did not think you could. Then I will see you at the last lift, Captain, and it will be the worst day of both our lives. Long Winter, out.', 'raider'],
            [XO, 'He was not threatening you. I think that is the worst of it.']] },
      ]),
      land('Land aboard the Windward'),
    ],
    beats: [
      { t: 3, say: [XO, 'There she is. The Long Winter. He built a ship to carry people and bolted guns on afterwards. You can see which he cared about.'] },
      { when: m => m.si === 3, after: 1, say: m => [HALE, m.story.firedOnFleeing ? 'Captain. Thank you for coming with your guns cold. One of my ships was running when you killed her. I say it so that it has been said. Now.' : 'Captain. Thank you for coming. I am told you still have tape on your guns. I have the same on mine.', 'raider'] },
      { when: m => m.si === 3, after: 8, say: [HALE, 'I was a harbour pilot. I brought ships in. Then there were no harbours, and somebody had to bring these people somewhere.', 'raider'] },
      { when: m => m.wave && m.wave.every(r => r.beaten || !r.alive), say: [TAC, 'Jackals are running. Long Winter is holding air. Captain, you just flew cover for Tomas Hale.'] },
    ],
    onHail: m => m.say('Unknown ship', 'Hale! You do not get to sell us for a seat. Nobody does.', 'raider'),
    onBreakOff: m => m.say('Unknown ship', ['Hit. Out.', 'Breaking off.', 'This is not over, Hale.'][Math.min(2, m.drivenOff - 1)], 'raider'),
    panel: m => m.si >= 2 ? rows('LONG WINTER', '', [{ name: 'HULL', frac: Math.max(0, m.lw.hull / 2400), text: Math.round(100 * Math.max(0, m.lw.hull) / 2400) + '%', bad: m.lw.hull < 800 }]) : null,
    debrief: m => ({ title: { hull: 'A thirteenth keel', carry: 'Your word', none: 'Nothing to give' }[m.out.deal] || 'The offer',
      text: { hull: 'There is a thirteenth keel in the Ark Yard now with no number on it, and riggers plating it between shifts with welders who came up from the ice. It appears on no UNJSC document. Hale\'s ships have taken up station round the lift corridors, and they are not there to raid.',
        carry: 'The Windward has promised her own hold to three thousand one hundred people who are on nobody\'s list. Lindqvist has started measuring the hangar deck for bunks. Hale\'s ships have taken up station round the lift corridors, and they are not there to raid.',
        none: 'Hale went back to his camps with nothing. He still has six ships that will follow him, and three thousand one hundred people, and ten months. He has said where he will be on the last day.' }[m.out.deal] || '' }),
    result: (m, r) => ({ success: true, lines: [['Jackals driven off', r.drivenOff + ' / 3'], ['Hale', { hull: 'promised a hull', carry: 'promised your hold', none: 'refused' }[m.out.deal] || ''], ['Long Winter', Math.round(100 * Math.max(0, m.lw.hull) / 2400) + '%']] }),
  },
  // ------------------------------------------------------------------------------------------------ 22
  {
    id: 'a3-storm-season', act: 3, n: 22, title: 'Storm Season', date: '2097-01-17T07:30:00',
    place: { lat: 31, lon: -80, alt: 420e3, heading: 55, lead: 240, site: { name: 'Lift Site 11, Savannah Ice Front', lat: 31, lon: -80 } },
    station: { name: 'Terminal Eleven', spec: 'station' }, start: { behind: 12e3 },
    where: 'Low Earth orbit, 420 km · 17 January 2097',
    intro: s => [
      [SCI, 'It is the Moon again, Captain. Its new orbit has been dragging every dead satellite and every piece of every wrecked station into the same band of sky. Twice a year the band crosses the lift corridors. We have started calling it storm season.', 'radio'],
      s.openData ? [SCI, 'Because the tracking data was made public in eighty-nine, there are eleven thousand people on the ground with telescopes sending me fixes. I can give you the storm to the minute, and it will be shorter than it might have been: they have been calling the big pieces for weeks, and the terminals have been moving out of the way.', 'radio']
        : [SCI, 'I have the fleet\'s own tracking and nothing else. The data has been under seal since eighty-nine, so nobody on the ground is watching for us. I can give you the storm to the quarter hour. It will be a long one.', 'radio'],
      [XO, 'Two drop-ships are already off the ice at Savannah. They cannot go back down; the pad broke up behind them. So we stand in front of the terminal and take it.'],
    ],
    brief: ['A band of wreckage is about to cross the lift corridor, and two drop-ships from Savannah are already climbing through it.',
      'Put the Windward between the storm and Terminal Eleven, launch in an interceptor, and break up the pieces before they reach the ship and the arms.',
      'Then see the drop-ships dock, and land.'],
    setup(m) { m.convoy = liftConvoy(m, { names: ['Avocet', 'Dunlin'], site: m.sc.place.site, preroll: 290 }); },
    steps: m => {
      const C = m.convoy, over = () => C.tau() <= 0 || !C.flying().length;
      return [
        reach('Put the Windward in front of Terminal Eleven', () => m.station, { standoff: 2600, sign: 1, giveUp: mm => mm.time >= 150 }),
        launch('Launch in an interceptor (L)'),
        storm('Break up the wreckage before it reaches the ship', { secs: m.story.openData ? 75 : 105, every: 1.7, speed: 460 }),
        wait('See the drop-ships dock', over, { warp: 4, ref: () => C.flying()[0], aim: () => C.flying()[0] }),
        land('Land aboard the Windward'),
      ];
    },
    beats: [
      { t: 4, say: ['Terminal Eleven', 'Windward, Terminal Eleven. We have pulled the arms in as far as they go. Six thousand people on this ring, Captain, and no shutters.', 'radio'] },
      { when: m => m.si === 2, after: 2, say: [SCI, 'Here it comes. The first pieces are the small fast ones. The big ones are slower. Most of this was Kestrel Ring.', 'radio'] },
      { when: m => m.si === 2, after: 40, say: [DECK, 'Something just went past the bridge windows with a hatch handle still on it.'] },
      { when: m => m.si === 3, after: 2, say: m => [SCI, (m.stats.struck || 0) <= 2 ? 'That is the back of it. You hardly let a thing through.' : 'That is the back of it. The Windward took some of that for the terminal. She will want a week in dock.', 'radio'] },
      { when: m => m.si === 3 && !m.convoy.flying().length, say: m => ['Terminal Eleven', `Avocet and Dunlin: hard dock. ${fmt(m.convoy.safe())} aboard. The arms are scratched and nothing else is.`, 'radio'] },
      { when: m => m.si === 4, after: 3, say: [XO, 'Seven months, Captain. Rao says there will be one more storm before August. He would not say which side of the tenth.'] },
    ],
    panel: m => m.si >= 2 ? rows('STORM', '', [{ name: 'WINDWARD', frac: m.carrier.hull / m.carrier.spec.hull, text: Math.round(100 * m.carrier.hull / m.carrier.spec.hull) + '%', bad: m.carrier.hull < 1400 }, ...lifterRows(m.convoy)]) : null,
    debrief: (m, r) => ({ title: 'Storm season', text: `The band crossed the corridor in ${m.story.openData ? 'a little over a minute' : 'nearly two minutes'} and the Windward stood in it. The ship took ${m.stats.struck || 0} strike${(m.stats.struck || 0) === 1 ? '' : 's'}; Terminal Eleven took none. ${fmt(r.saved)} people from Savannah are aboard. `
      + (m.story.openData ? 'Rao read out a list of towns that night: the places the ground observers had been watching from. Some of them are under the ice now. They kept sending fixes until the power went.' : 'Rao said afterwards that with watchers on the ground he could have halved it. He did not say whose decision it was that there were none. He did not need to.') }),
    result: (m, r) => liftResult(m, r, [['Strikes on the ship', String(m.stats.struck || 0)], ['Hull', Math.round(100 * m.carrier.hull / m.carrier.spec.hull) + '%']]),
  },
  // ------------------------------------------------------------------------------------------------ 23
  {
    id: 'a3-two-pads', act: 3, n: 23, title: 'Two Pads', date: '2097-05-02T13:20:00',
    place: { lat: 28.5, lon: -80.6, alt: 420e3, heading: 58, lead: 250, site: { name: 'Lift Site 14, Canaveral', lat: 28.5, lon: -80.6 } },
    station: { name: 'Terminal Seven', spec: 'station' }, start: { behind: 13e3 },
    where: 'Low Earth orbit, 420 km · 2 May 2097',
    intro: s => [
      [XO, 'Canaveral. The last site in the north. The shelf under it is breaking up and the engineers give it one more launch before the pads go into the sea.'],
      [DIR, 'Captain, Marsh. There are two pads on that shelf. Pad A is ours: two drop-ships, sixteen hundred people from the list, drive engineers and their families, people the arks cannot run without. Pad B is not ours. Hale\'s camp built it. Three drop-ships patched out of wrecks, twenty-four hundred people, none of them on anything. The shelf will carry one launch. I am required to tell you that the UNJSC\'s orders are Pad A.', 'radio'],
      truce(s) ? [XO, 'She said "required to tell you", Captain. I have served under Marsh for eight years. That is as close as she comes to asking.']
        : [XO, 'Hale has ships over that shelf. If Pad A lifts, he will come for it with everything. If Pad B lifts, the UNJSC will come for you.'],
    ],
    brief: ['The Canaveral ice shelf will carry one more launch. Two pads are ready: the UNJSC\'s, with 1,600 listed people, and the camp\'s, with 2,400 people on no list in three patched drop-ships.',
      'You are the escort, so the pad chiefs have agreed that the word is yours. Decide, then bring the Windward to Terminal Seven.',
      'Whichever pad lifts will need you on the way up.'],
    setup(m) { m.convoy = null; },
    steps: m => {
      const C = () => m.convoy, over = () => !C().flying().length, weak = () => C().lifters[2];
      const camp = () => m.out.pad === 'camp';
      return [
        wait('Stand by', 7, { warp: 1, silent: true }),
        choice('pad', 'Canaveral', 'Windward, Canaveral. Both pad chiefs on the line. The shelf is cracking under us as we speak. We have agreed between us that we will not be the ones to choose. Pad A, sixteen hundred, listed. Pad B, twenty-four hundred, not. Which pad lifts, Captain?', [
          { key: 'listed', label: 'Pad A. The arks cannot fly without the people on it.', set: { lastSite: 'listed' },
            then(mm) { mm.convoy = liftConvoy(mm, { names: ['Gannet', 'Tern'], site: mm.sc.place.site, preroll: 260 - mm.time }); },
            reply: [['Canaveral', 'Pad A. Lifting. Pad B chief says... never mind what he says. He is helping us clear the gantry.', 'radio']] },
          { key: 'camp', label: 'Pad B. Twenty-four hundred is more than sixteen hundred.', set: { lastSite: 'camp' },
            then(mm) { mm.convoy = liftConvoy(mm, { names: ['Hope of Tampa', 'Second Chance', 'Old Florida'], site: mm.sc.place.site, preroll: 300 - mm.time }); },
            reply: [['Canaveral', 'Pad B. Lifting. Pad A chief is standing his people down. Some of them are helping carry the camp\'s children to the ramp.', 'radio'], [DIR, 'Noted, Captain.', 'radio']] },
        ]),
        reach('Bring the Windward to Terminal Seven', () => m.station, { standoff: 3000, giveUp: mm => mm.time >= 150 }),
        later(() => camp() ? launch('Launch in a tug (L)', 'tug', { skipIf: over }) : launch('Launch in an interceptor (L)', 'interceptor', { skipIf: over })),
        later(() => camp()
          ? wait('Stand by the patched drop-ships as they climb', mm => C().tauOf(weak()) < 100 || over(), { warp: 2, aim: () => weak(), ref: () => weak(), craftGoal: mm => ({ ...mm.at(weak(), { up: 500 }), vmax: 600 }),
            end(mm) { const l = weak(); if (!l.alive) return; l.stalled = true; mm.stall = mm.time + 120; mm.say('Drop-ship Old Florida', 'Windward, Old Florida. The drive is a wreck we dug out of a swamp and it has just remembered that. We are on the reserve. Two minutes.', 'alert'); } })
          : clear(truce(m.story) ? 'Drive off the jackals' : 'Drive off Hale\'s ships', mm => { const tr = truce(mm.story);
            mm.say(TAC, tr ? 'Two drives, Captain. Jackals. Hale\'s own ships are holding off to the east. He is letting it lift.' : 'Three drives. It is Hale, all of it. He watched his own pad stood down an hour ago.', 'alert');
            return (mm.wave = mm.raid(tr ? 2 : 3, { from: 22e3, near: C().flying()[0], names: tr ? JACKALS : null, tough: 1 })); }, { until: mm => C().tau() < 14 || !C().flying().length })),
        later(() => camp() ? dock('Clamp on above Old Florida\'s hub and feed her drive', () => weak(), { port: [0, 34, 0], range: 50, speed: 12, secs: 4, label: 'POWER LINK', deadline: mm => mm.stall,
          onDone(mm, ok) { const l = weak(); l.stalled = false; if (ok) mm.say('Drop-ship Old Florida', 'She is back! She is climbing! I am going to kiss this drive, and then I am never going near it again.', 'radio');
            else if (l.alive) { l.alive = false; mm.world.emit('destroyed', { id: l.id, kind: 'lifter', name: l.name, pos: l.pos.slice() }); } } }) : skip()),
        wait('See the drop-ships dock', over, { warp: 4, ref: () => C().flying()[0], aim: () => C().flying()[0] }),
        land('Land aboard the Windward'),
      ];
    },
    beats: [
      { when: m => m.si === 2, after: 3, say: m => m.out.pad === 'camp' ? [HALE, 'Windward. Hale. I heard. My ships will keep everything else off that corridor. You keep those three old wrecks in the air.', 'raider'] : [XO, 'Take us in, Captain. Whatever comes up after those drop-ships, it is coming now.'] },
      { when: m => m.wave && m.wave.every(r => r.beaten || !r.alive), say: [TAC, 'They are breaking off.'] },
      { when: m => m.convoy && m.si >= 6 && !m.convoy.flying().length, say: m => ['Terminal Seven', `Hard dock. ${fmt(m.convoy.safe())} aboard. Canaveral has gone off the air, Windward. The shelf went a few minutes ago.`, 'radio'] },
    ],
    onHail: m => m.say('Unknown ship', truce(m.story) ? 'Sixteen hundred seats going begging. Cut your drives.' : 'You stood down our pad. Our pad. Cut your drives or lose them.', 'raider'),
    onBreakOff: m => m.say('Unknown ship', ['Hit. Breaking off.', 'Pulling out.', 'Drive is gone.', 'Enough.'][Math.min(3, m.drivenOff - 1)], 'raider'),
    onLost: (m, e) => { if (e.kind === 'lifter') m.say('Terminal Seven', `We have lost ${e.short}. Eight hundred people.`, 'alert'); },
    panel: m => !m.convoy || m.si < 2 ? null : m.stall && m.convoy.lifters[2] && m.convoy.lifters[2].stalled ? rows('OLD FLORIDA', '', [{ name: 'RESERVE', frac: Math.max(0, (m.stall - m.time) / 120), text: mmss(m.stall - m.time), bad: m.stall - m.time < 30 }]) : m.convoy.panel(),
    debrief: (m, r) => ({ title: m.out.pad === 'camp' ? 'Pad B' : 'Pad A',
      text: (m.out.pad === 'camp' ? `${fmt(r.saved)} people from the camp at Canaveral reached Terminal Seven in drop-ships built out of wrecks` + (r.lost ? `; ${fmt(r.lost)} did not. ` : '. ') + 'Sixteen hundred listed people, with the trades the arks were planned round, watched them go from Pad A. The shelf went into the sea that afternoon. The UNJSC has relieved you of command, effective the eleventh of August.'
        : `${fmt(r.saved)} listed people from Pad A reached Terminal Seven` + (r.lost ? `; ${fmt(r.lost)} did not. ` : '. ') + 'Twenty-four hundred people stood on Pad B and watched them go. The shelf went into the sea that afternoon. Some of the camp got off it on foot, northward, on to the ice.')
        + ' There is one lift site left on Earth.' }),
    result: (m, r) => liftResult(m, r, [['Pad', m.out.pad === 'camp' ? 'B, the camp' : 'A, the list'], ['Left on the shelf', m.out.pad === 'camp' ? '1,600' : '2,400']]),
  },
  // ------------------------------------------------------------------------------------------------ 24
  {
    id: 'a3-the-last-lift', act: 3, n: 24, title: 'The Last Lift', date: '2097-08-09T06:00:00',
    place: { lat: 5.2, lon: -52.8, alt: 420e3, heading: 80, lead: 250, site: { name: 'Lift Site 20, Kourou', lat: 5.2, lon: -52.8 } },
    station: { name: 'Terminal One', spec: 'station' }, start: { behind: 12e3 },
    where: 'Low Earth orbit, above the equator · 9 August 2097',
    intro: s => [
      [XO, 'Kourou, five degrees north. The last pad on Earth with power. Three drop-ships, a thousand each. After this there is nothing left on the ground that can reach us.'],
      truce(s) ? [HALE, 'Windward, Long Winter. We are on your wing. I have four ships left that will fly for me and they are all here. The jackals will throw everything at this one; it is the last thing in the sky worth taking. Tell me where you want us.', 'raider']
        : [TAC, 'Six drives over the site already, Captain, and it is Hale himself. He said where he would be. Then there is a second group forming behind them that I do not think is his at all.'],
      s.cruiserAlly ? [SORENSEN, 'Halcyon is in the corridor with every turret manned. My people from Norfolk came up on Tuesday. I pay my debts, Captain.', 'radio']
        : [DECK, 'Three Kites on the rail and all the tape is off. Bring them back if you can, Captain. If you cannot, bring yourself.'],
    ],
    brief: ['The last lift from Earth: three drop-ships from Kourou, a thousand people each. Tomorrow the fleet leaves.',
      'Bring the Windward to Terminal One and launch in an interceptor. Everyone who wants a drop-ship will come for these three, in two waves.',
      'See them on to the arms. There will not be another.'],
    setup(m) { m.convoy = liftConvoy(m, { names: ['Albatross', 'Kittiwake', 'Skua'], site: m.sc.place.site, preroll: 215, seats: 1000 }); halcyon(m);
      if (truce(m.story)) m.wing = [0, 1].map(i => m.ally('raider', { name: i ? 'Hale\'s Tern' : 'Hale\'s Gull', post: mm => mm.at(mm.station, { along: -1800, up: -600, across: i ? 1500 : -1500 }) }, m.at(m.station, { along: -4000, up: -800, across: i ? 1700 : -1700 }))); },
    steps: m => {
      const C = m.convoy, over = () => C.tau() <= 0 || !C.flying().length, tr = truce(m.story);
      return [
        reach('Bring the Windward to Terminal One', () => m.station, { standoff: 3000, giveUp: mm => mm.time >= 130 }),
        beat(mm => { mm.wave = mm.raid(3, { from: 23e3, near: C.flying()[0], names: tr ? JACKALS : null, tough: 1.15 }); mm.say(TAC, tr ? 'First wave. Three jackals, coming straight up the corridor.' : 'First wave. Three of Hale\'s, coming straight up the corridor.', 'alert'); }),
        launch('Launch in an interceptor (L)', 'interceptor', { skipIf: over }),
        clear('Drive off the first wave', mm => mm.wave, { until: mm => C.tau() < 14 || !C.flying().length }),
        later(() => !over() ? clear('Drive off the second wave', mm => { mm.say(TAC, 'Second wave! Three more. They are not even trying to take a drop-ship whole, Captain, they are just shooting.', 'alert');
          return (mm.wave2 = mm.raid(3, { from: 16e3, near: C.flying()[0], names: tr ? JACKALS.slice(3) : ['Raider Four', 'Raider Five', 'Raider Six'], tough: 1.25 })); }, { until: mm => C.tau() < 14 || !C.flying().length }) : skip()),
        wait('See the last drop-ships dock', over, { warp: 4, ref: () => C.flying()[0], aim: () => C.flying()[0] }),
        land('Land aboard the Windward'),
      ];
    },
    beats: [
      { t: 20, say: ['Kourou', 'Windward, Kourou pad. All three are away. That is the last of them. We are going to turn the lights off down here now, and go and stand outside and watch you.', 'radio'] },
      { when: m => m.si >= 3 && !!m.wing, after: 4, say: [HALE, 'Long Winter to all of mine: the drop-ships are not to be touched. Anything shooting at a drop-ship is to be touched a great deal.', 'raider'] },
      { when: m => m.si >= 3 && !!m.cruiser, after: 8, say: [SORENSEN, 'Halcyon is engaging. All turrets. Drives only, if they give you the choice.', 'radio'] },
      { when: m => m.wave && m.wave.every(r => r.beaten || !r.alive) && m.si <= 4, say: [TAC, 'First wave is breaking.'] },
      { when: m => m.wave2 && m.wave2.every(r => r.beaten || !r.alive), say: m => truce(m.story) ? [TAC, 'They are running. All of them. Captain, Hale\'s ships are forming up on the drop-ships. They are escorting them in.'] : [TAC, 'They are running. That is all of them. Hale is not transmitting.'] },
      { when: m => m.si >= 5 && !m.convoy.flying().length, say: m => ['Terminal One', m.convoy.safe() === 3000 ? 'Albatross, Kittiwake, Skua: hard dock. Three thousand. Windward, that was the last lift from Earth, and you brought all of it.' : `Hard dock. ${fmt(m.convoy.safe())} aboard. Windward, that was the last lift from Earth.`, 'radio'] },
      { when: m => m.si === 6, after: 4, say: m => truce(m.story) ? [HALE, 'That is the last of them up, then. Tomorrow, Captain.', 'raider'] : [HALE, 'Windward. Hale. I have two ships left and three thousand people on the ice who watched that from the ground. I said it would be the worst day. I was wrong. That is tomorrow.', 'raider'] },
    ],
    onHail: m => m.say('Unknown ship', truce(m.story) ? 'Last ones up. If we cannot have them, nobody has them.' : 'This is the last lift, Windward. You know why we are here. Cut their drives.', 'raider'),
    onBreakOff: m => m.say('Unknown ship', ['Hit. Breaking off.', 'Drive is gone.', 'Pulling out.', 'We are finished here.', 'Cannot hold.', 'It is over. It is over.'][Math.min(5, m.drivenOff - 1)], 'raider'),
    onLost: (m, e) => { if (e.kind === 'lifter') m.say('Terminal One', `We have lost ${e.short}. A thousand people.`, 'alert'); },
    panel: m => (m.time > 10 ? m.convoy.panel() : null),
    debrief: (m, r) => ({ title: r.saved === 3000 ? 'The last lift' : r.saved ? 'The last lift' : 'Nothing came up',
      text: (r.saved === 3000 ? 'Three thousand people came up from Kourou and every one of them is aboard Terminal One. ' : r.saved ? `${fmt(r.saved)} people came up from Kourou. ${fmt(r.lost)} did not. ` : 'No drop-ship from Kourou reached the terminal. ')
        + 'The pad crew switched off the lights and went outside to watch. There is nothing left on Earth that can reach orbit. '
        + (truce(m.story) ? 'Hale\'s ships flew the last corridor on your wing. Nobody on the UNJSC has decided what to call that.' : 'Hale has two ships left, and three thousand one hundred people, and one day.') + ' The fleet leaves in the morning.' }),
    result: (m, r) => liftResult(m, r, [['Raiders driven off', r.drivenOff + ' / 6'], ['Interceptors lost', String(r.fightersLost)]]),
  },
];
