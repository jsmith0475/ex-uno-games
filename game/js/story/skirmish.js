// Instant-action Skirmish scenarios for repeatable fleet combat outside the campaign.
import { SPECS } from '../sim/specs.js';
import { makeEntity } from '../sim/world.js';
import { launch, clear, wait } from '../sim/mission.js';

export const SKIRMISHES = [
  {
    id: 'skirmish-dogfight',
    title: 'Interceptor Dogfight',
    desc: 'Launch immediately in a Swift interceptor with 6 guided missiles against a raider wing in low Earth orbit.',
    date: '2095-03-14T10:52:00',
    place: { primary: 'earth', alt: 420e3, lat: 34, lon: -74, heading: 55, name: 'Hatteras Orbit' },
    start: { behind: 2200 },
    setup(m) {
      m.ally('interceptor', { name: 'Escort One' }, m.at(m.carrier, { across: 600, up: 120 }));
      m.ally('interceptor', { name: 'Escort Two' }, m.at(m.carrier, { across: -600, up: 120 }));
      m.raid(4, { from: 4200 });
    },
    steps(m) {
      return [
        launch('Launch the Swift interceptor', 'interceptor'),
        clear('Clear all hostile raiders', () => m.raiders),
        wait('Sector clear', 2),
      ];
    },
    debrief(m, r) {
      return r.success
        ? { title: 'Skies Clear', text: `You cleared the sector with ${m.kills} raiders destroyed.` }
        : { title: 'Skirmish Lost', text: 'The Windward was lost in the engagement.' };
    },
  },
  {
    id: 'skirmish-convoy',
    title: 'Convoy Defense',
    desc: 'Guard two civilian lifters climbing through debris while raiders strike from two vectors.',
    date: '2096-06-18T14:20:00',
    place: { primary: 'earth', alt: 450e3, lat: 28, lon: -80, heading: 72, name: 'Canaveral Ascent' },
    start: { behind: 3000 },
    setup(m) {
      m.ally('interceptor', { name: 'Escort One' }, m.at(m.carrier, { across: 600, up: 120 }));
      m.ally('interceptor', { name: 'Escort Two' }, m.at(m.carrier, { across: -600, up: 120 }));
      for (let i = 0; i < 2; i++) {
        const p = m.at(m.carrier, { along: 1200 + i * 900, across: (i === 0 ? -700 : 700), up: 150 });
        const lf = m.world.add(makeEntity(SPECS.lifter, { name: `Lifter ${i + 1}`, team: 'remnant', ...p }));
        m.movers.push({ e: lf, place(mi, e, dt) { e.pos = [e.pos[0] + e.vel[0] * dt, e.pos[1] + e.vel[1] * dt, e.pos[2] + e.vel[2] * dt]; } });
      }
      m.raid(5, { from: 5200 });
    },
    steps(m) {
      return [
        launch('Launch an interceptor to defend the convoy', 'interceptor'),
        clear('Defend the lifters and drive off the raiders', () => m.raiders),
        wait('Convoy clear', 3),
      ];
    },
    debrief(m, r) {
      return r.success
        ? { title: 'Convoy Saved', text: `Raiders repelled with ${m.kills} kills.` }
        : { title: 'Convoy Lost', text: 'The defense broke before the lifters cleared orbit.' };
    },
  },
  {
    id: 'skirmish-cruiser',
    title: 'Lunar Crossfire',
    desc: 'Fight alongside an old navy cruiser in lunar orbit against a heavy raider pack.',
    date: '2094-09-02T08:00:00',
    place: { primary: 'moon', alt: 140e3, sunlit: true, name: 'Lunar High Orbit' },
    start: { behind: 2800 },
    setup(m) {
      m.ally('cruiser', { name: 'RSN Vanguard' }, m.at(m.carrier, { across: 1200, up: 250 }));
      m.ally('interceptor', { name: 'Escort One' }, m.at(m.carrier, { across: -600, up: 120 }));
      m.raid(6, { from: 5500 });
    },
    steps(m) {
      return [
        launch('Launch from the hangar', 'interceptor'),
        clear('Eliminate the raider pack', () => m.raiders),
        wait('Orbit secured', 2),
      ];
    },
    debrief(m, r) {
      return r.success
        ? { title: 'Orbit Secured', text: `All raiders cleared over the Moon (${m.kills} kills).` }
        : { title: 'Defeat Over the Moon', text: 'The Windward did not survive the crossfire.' };
    },
  },
];
