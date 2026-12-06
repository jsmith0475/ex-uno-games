// Act 3, "The Lifts" (2095 to 2097). The ice is at the Carolinas; lifters bring people up to terminals in orbit, and
// the people left behind come for the seats. Names, dates and numbers are placeholders invented for this fan game.
import { reach, launch, land, clear, wait, beat } from '../sim/mission.js';
import { liftConvoy } from './lifts.js';
import { XO, TAC, DECK } from './cast.js';

const fmt = n => n.toLocaleString('en-US');

export const ACT3 = [
  // ------------------------------------------------------------------------------------------------ 15
  {
    id: 'a3-first-lift', act: 3, n: 15, title: 'First Lift', date: '2095-03-14T10:52:00',
    place: { lat: 35.2, lon: -75.5, alt: 420e3, heading: 49.5, lead: 270, site: { name: 'Lift Site 7, Hatteras Ice Shelf', lat: 35.2, lon: -75.5 } },
    station: { name: 'Terminal Seven', spec: 'station' }, start: { behind: 30e3 },
    where: 'Low Earth orbit, 420 km · 14 March 2095',
    intro: [
      [XO, 'The ice reached the Carolinas over the winter. Lift Site 7 at Hatteras has perhaps two seasons left before the shelf closes over it.'],
      [TAC, 'Three lifters on the pad, eight hundred each. And the people outside the fence have ships of their own now. Scrap, but they fly.'],
    ],
    brief: ['Three GEM lifters, Heron, Ibis and Egret, have left Lift Site 7 at Hatteras with 800 people each. They reach Terminal Seven in eight minutes.',
      'Bring the Windward to the terminal, thirty kilometres ahead on your orbit. If raiders come for the lifters, launch in an interceptor and drive them off. A raider that is badly hit will break away; you do not have to destroy anyone.',
      'See the lifters on to the docking arms, then land back in your own hangar.'],
    setup(m) { m.convoy = liftConvoy(m, { names: ['Heron', 'Ibis', 'Egret'], site: m.sc.place.site }); },
    steps: m => {
      const C = m.convoy, over = () => C.tau() <= 0 || !C.flying().length;
      return [
        reach('Bring the Windward to Terminal Seven', () => m.station, { standoff: 3000, giveUp: mm => mm.time >= 170 }),
        beat(mm => { mm.wave = mm.raid(2, { from: 26e3, near: C.flying()[0] }); mm.say(TAC, 'Contacts! Two drives climbing out of the south, no transponders. Scrap hulls. They are going for the lifters.', 'alert'); }),
        launch('Launch in an interceptor (L)', 'interceptor', { skipIf: over }),
        clear('Drive off both raiders', mm => mm.wave, { until: mm => C.tau() < 16 || !C.flying().length }),
        wait('See the lifters dock', over, { warp: 4, ref: () => C.flying()[0], aim: () => C.flying()[0],
          end(mm) { const n = C.lifters.filter(l => l.alive).length;
            mm.say('Terminal Seven', n === 3 ? `Heron, Ibis, Egret: hard dock. ${fmt(n * 800)} people aboard. Thank you, Windward.` : n ? `Hard dock. ${fmt(n * 800)} people aboard. We should have had ${fmt(2400)}.` : 'No lifters on the arms. Nobody came up.', 'radio'); } }),
        land('Land aboard the Windward'),
      ];
    },
    beats: [
      { t: 0.5, say: [XO, 'Captain on the bridge. Terminal Seven is thirty kilometres ahead on our orbit. Three lifters are off the ice at Hatteras with two thousand four hundred people.'] },
      { t: 9, say: [XO, 'Take us in. Point at the terminal and burn, then flip and brake. Or give the word and the helm will fly it.'] },
      { t: 55, say: ['Terminal Seven', 'Windward, Terminal Seven. Arms are open and we are counting lifters. Good to have a carrier up here.', 'radio'] },
      { t: 177, when: m => m.time > 177 && m.playerCraft === 'carrier', say: [XO, 'Flight deck is ready, Captain. Kite One is yours. The helm will keep the ship.'] },
      { when: m => m.wave && m.wave.every(r => r.beaten), say: [TAC, 'Both contacts are running for the dark. The convoy is clear.'] },
      { when: m => m.si === 5 && m.playerCraft === 'fighter', say: [XO, 'Bring her home, Captain. The port bay is lit.'] },
    ],
    onHail: m => m.say('Unknown ship', 'Lifter convoy, cut your drives. There are four thousand of us on the ice and nobody sent a ship for us.', 'raider'),
    onBreakOff: m => m.say('Unknown ship', m.drivenOff === 1 ? 'Drive is hit. Breaking off. You cannot carry everyone, Captain. Remember us.' : 'Enough. Enough! We are leaving.', 'raider'),
    onLost: (m, e) => { if (e.kind === 'lifter') m.say('Terminal Seven', `We have lost ${e.short}. Eight hundred people.`, 'radio'); },
    panel: m => (m.time > 20 ? m.convoy.panel() : null),
    lose: m => null,
    debrief: (m, r) => r.saved === 2400 ? { title: 'Safe aboard', text: 'Every lifter is on the arms. Two thousand four hundred people who were on the ice this morning are in orbit tonight. The raiders said there were four thousand of them out there. Nobody has sent a ship for them.' }
      : r.saved > 0 ? { title: 'Safe aboard', text: `${fmt(r.saved)} people are aboard the terminal. ${fmt(2400 - r.saved)} did not come up. The raiders said there were four thousand of them on the ice.` }
        : { title: 'Lost', text: 'No lifter reached the terminal. Two thousand four hundred people did not come up.' },
    result: (m, r) => { const saved = m.convoy.safe(), lost = m.convoy.lifters.filter(l => !l.alive).length;
      return { success: saved > 0, saved, lost: 2400 - saved, of: 2400, liftersLost: lost,
        lines: [['People aboard', fmt(saved)], ['Lifters lost', String(lost)], ['Raiders driven off', r.drivenOff + ' / 2'], ['Interceptors lost', String(r.fightersLost)]] }; },
  },
];
