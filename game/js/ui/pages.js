// Two reading pages reached from the title: the back history of the story, and the science and maths that move the
// ships. The science page shows live numbers worked out by the same code that flies the game.
import { GM_EARTH, GM_MOON, GM_SUN, R_EARTH, latLonOf } from '../physics/earth.js';
import { elements, circularSpeed } from '../physics/orbit.js';

const esc = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

/** The back history. `acts` is the campaign's act list, so the page and the game cannot drift apart. */
export function historyHtml(acts) {
  return `<div class="eyebrow">BACK HISTORY</div><h2>The story so far</h2>
  <div class="read">
    <p class="lead">The Earth is going cold, there are not enough seats, and somebody has to decide who gets one. That somebody is you.</p>
    <h3>THE WORLD</h3>
    <p>Ex Uno: The Noah Protocol is set in the Ex Uno universe, an open storytelling world created by Jon Hill. From that world this game takes its spine: the <b>Age of Cataclysms</b> of 2089 to 2097, the <b>Interloper</b>, the <b>Apex War</b>, the <b>Noah Protocol</b> run by the United Nations Joint Space Command, the <b>Human Remnant</b> who escape, and the day the Earth is lost, <b>10 August 2097</b>, the Second Great Cataclysm.</p>
    <p>Everything else you meet here — the ship, the crew, the Ark Yard, every person and most dates and numbers — was invented for the game so that there would be a story to play. It is listed, line by line, in the game's placeholder file, and it is for the people who own Ex Uno to keep or replace.</p>
    <h3>WHERE THE GAME BEGINS</h3>
    <p>It is 2089, and humanity is spread across System 1 — Earth, the Moon, Mars and colonies out to the edge of the planets. You hold a captain's commission in the Royal Space Navy and are given a ship, <b>RSN Windward</b>: four hundred metres of carrier-transport, a hangar of interceptors and tugs, and a crew who served another captain for nine years.</p>
    <p>Then an astronomer finds a patch of sky where the stars are in the wrong place. Something dark and heavy is falling toward the Moon. Canon calls it <b>the Interloper</b>, a rogue planet from an unknown origin, and it is one of the first of the cataclysms to come.</p>
    <h3>THE AGE OF CATACLYSMS</h3>
    <p>Canon names ten disasters that strike System 1 across these eight years, in order: the Blast Wave, the Interloper's Intervention, the Advent of Utu (a new star), the First Death Valley, the Great Freeze, the Second Death Valley, the Parting, the Journey of Tundra, the First Great Cataclysm, and the Avalon Arrival. Ex Uno has published the names but not yet what each one is or when it falls, so the game plays out the two it can — the Interloper's pass and the Freeze — and leaves the rest as placeholders awaiting Jon Hill's timeline.</p>
    <h3>THE EIGHT YEARS</h3>
    ${acts.map(a => `<div class="actrow"><div><b>ACT ${a.n}</b><span>${esc(a.years)}</span></div><div><b>${esc(a.title)}</b><p>${esc(a.line)}</p></div></div>`).join('')}
    <h3>THE PROTOCOL</h3>
    <p>The Noah Protocol is the United Nations Joint Space Command's answer to the end: draw up sealed lists of who can be saved, run the drop-ship schedules that lift them, keep the arks and the fleets moving, and keep the people who are not on the lists from finding out. In the game your yard behind the Moon can seat about two million; across every yard in System 1, fewer than seven hundred million of nine billion will get away. In the years after, they will call themselves the Human Remnant.</p>
    <p>So this is not only a flying game. You navigate, you fight, you move people from the ice to orbit, and between those things you are asked questions with no clean answer: who is told the truth, who boards first, who is on the list, what you owe the people who are not. The ship's log remembers every answer, and the ending is written from them.</p>
    <h3>WHO YOU WILL MEET</h3>
    <p><b>Commander Okafor</b>, your first officer, who knows the ship better than you do. <b>Lieutenant Reyes</b> at tactical, whose brother is on a station in the Interloper's path. <b>Chief Lindqvist</b>, who runs the hangar deck. <b>Joss Varga</b>, a rigger who becomes foreman of the Ark Yard. And <b>Tomas Hale</b>, a harbour pilot who speaks for the people left off the list, and who is not wrong about everything.</p>
    <p class="small">Unofficial and fan-made. Ex Uno, its names and its story belong to Jon Hill. The Interloper, the Windward, every person named above, and every date and number other than the departure date are placeholders invented for this game, not Ex Uno canon.</p>
  </div>`;
}

const fmt = (x, d = 0) => x.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });

/** Live numbers for the ship in the scene behind the page, from the simulation's own state. */
export function liveNumbers(mission) {
  const w = mission.world, e = mission.player;
  const r = Math.hypot(e.pos[0], e.pos[1], e.pos[2]), v = Math.hypot(e.vel[0], e.vel[1], e.vel[2]);
  const el = elements(e.pos, e.vel, GM_EARTH);
  const dm = Math.hypot(w.moon[0], w.moon[1], w.moon[2]), ds = Math.hypot(w.sun[0], w.sun[1], w.sun[2]);
  const gE = GM_EARTH / (r * r);
  // what the Moon and the Sun change at the ship: their pull here minus their pull on the Earth's centre (the tide)
  const tide = (b, gm) => { const dx = b[0] - e.pos[0], dy = b[1] - e.pos[1], dz = b[2] - e.pos[2], d = Math.hypot(dx, dy, dz), db = Math.hypot(b[0], b[1], b[2]);
    const k1 = gm / (d * d * d), k2 = gm / (db * db * db); return Math.hypot(dx * k1 - b[0] * k2, dy * k1 - b[1] * k2, dz * k1 - b[2] * k2); };
  const bound = el.e < 1 && el.a > 0;
  return {
    alt: (r - R_EARTH) / 1000, r: r / 1000, v, vc: circularSpeed(r), vesc: Math.sqrt(2 * GM_EARTH / r),
    period: bound ? 2 * Math.PI * Math.sqrt(el.a ** 3 / GM_EARTH) / 60 : null,
    ecc: el.e, energy: v * v / 2 - GM_EARTH / r,
    gE, gMoon: tide(w.moon, GM_MOON), gSun: tide(w.sun, GM_SUN), moon: dm / 1000, sun: ds / 1000,
    date: mission.sc && mission.sc.date, ground: latLonOf(e.pos, w.t), clock: w.time,
  };
}

export function liveHtml(n) {
  const row = (k, v, note = '') => `<div><span>${k}</span><b>${v}</b><i>${note}</i></div>`;
  const g = n.ground, ll = g ? `${fmt(Math.abs(g.lat), 2)}°${g.lat >= 0 ? 'N' : 'S'} ${fmt(Math.abs(g.lon), 2)}°${g.lon >= 0 ? 'E' : 'W'}` : '';
  return (g ? row('The ground under the ship', ll, 'the Earth turns beneath the orbit') : '') + row('Height above the ground', fmt(n.alt, 2) + ' km', 'distance from the Earth\'s centre ' + fmt(n.r) + ' km')
    + row('Speed', fmt(n.v, 1) + ' m/s', 'measured against the Earth\'s centre')
    + row('Speed for a circle at this height', fmt(n.vc) + ' m/s', '√(μ / r)')
    + row('Speed to leave the Earth from here', fmt(n.vesc) + ' m/s', '√(2μ / r)')
    + row('Time for one orbit', n.period ? fmt(n.period, 1) + ' minutes' : 'not a closed orbit', '2π √(a³ / μ)')
    + row('How stretched the orbit is', fmt(n.ecc, 4), 'eccentricity: 0 is a circle')
    + row('Earth\'s pull on the ship', fmt(n.gE, 3) + ' m/s²', 'μ / r²')
    + row('What the Moon changes', n.gMoon.toExponential(2) + ' m/s²', 'the Moon is ' + fmt(n.moon) + ' km away today')
    + row('What the Sun changes', n.gSun.toExponential(2) + ' m/s²', 'the Sun is ' + fmt(n.sun / 1e6, 2) + ' million km away today');
}

export function scienceHtml() {
  return `<div class="eyebrow">UNDER THE HOOD</div><h2>The science and the maths</h2>
  <div class="read">
    <p class="lead">Nothing in this game flies on rails. Every ship, every lifter and every shot is a body falling around the real Earth, and the game works out that fall sixty times a second.</p>
    <h3>RIGHT NOW, BEHIND THIS PAGE</h3>
    <p>These numbers are being computed for the ship you can see, by the same code that flies it. They change as you watch.</p>
    <div class="live" id="live"></div>
    <h3>1. AN ORBIT IS FALLING AND MISSING</h3>
    <p>A ship in orbit is not floating. It is falling toward the Earth the whole time, while moving sideways so fast that the ground curves away beneath it as quickly as it falls. At 400 km up that sideways speed is about 7.7 km every second.</p>
    <p class="eq">a = −μ r / |r|³ &nbsp;&nbsp; with μ = G × (mass of the Earth) = 398,600 km³/s²</p>
    <p>That one line is Newton's law of gravity. The game applies it to every craft on every step. Nothing tells a ship to go round in a circle: the circle is what you get when you keep falling and keep missing.</p>
    <h3>2. THE REAL SKY FOR THE REAL DATE</h3>
    <p>Each mission has a date between 2089 and 2097. The game starts the Sun, the Moon and the planets from positions published by NASA's Jet Propulsion Laboratory (the Horizons service, with the DE440 masses), then carries all eleven bodies forward itself, each one pulling on every other.</p>
    <p>So the Moon is where it will really be on that day, the Sun lights the Earth from the correct side, and the day and night you see on the ground are the right ones for that hour.</p>
    <h3>3. THREE PULLS ON EVERY SHIP</h3>
    <p>A ship near the Earth feels the Earth most. It also feels the Moon and the Sun. What matters is not their whole pull but the difference between their pull on the ship and their pull on the Earth, which is the same effect that raises the tides.</p>
    <p class="eq">a = a<sub>Earth</sub> + Σ μ<sub>b</sub> [ (r<sub>b</sub> − r) / |r<sub>b</sub> − r|³ − r<sub>b</sub> / |r<sub>b</sub>|³ ] &nbsp;&nbsp; for b = Moon, Sun</p>
    <p>Near the Earth this is a few millionths of the Earth's pull. Out at the Ark Yard, behind the Moon, it decides everything.</p>
    <h3>4. STEPPING TIME WITHOUT LOSING ENERGY</h3>
    <p>A computer cannot move a ship smoothly. It moves it in small steps, and a careless method gains or loses a little energy on each one, so orbits slowly spiral out or decay. The game uses methods built not to do that.</p>
    <p>Ships move by <b>velocity Verlet</b>, sixty steps a second: half a push from gravity and the drive, a move, then the other half push using gravity at the new place.</p>
    <p class="eq">v½ = v + (g(x) + a<sub>drive</sub>) Δt/2 &nbsp;→&nbsp; x′ = x + v½ Δt &nbsp;→&nbsp; v′ = v½ + (g(x′) + a<sub>drive</sub>) Δt/2</p>
    <p>The Sun, Moon and planets use a sixth-order <b>symplectic</b> scheme (Yoshida, 1990): seven of those push-and-move stages per step with carefully chosen weights, one of them negative. Run it backwards and it retraces its own path, and its energy error stays bounded instead of growing.</p>
    <h3>5. WHY CATCHING ANOTHER SHIP IS STRANGE</h3>
    <p>For any closed orbit, the time to go round depends only on its size:</p>
    <p class="eq">T = 2π √(a³ / μ)</p>
    <p>A lower orbit is smaller, so it is faster and laps a higher one. To catch a station ahead of you, you slow down, drop lower, and overtake it from below. Speeding up lifts you into a bigger, slower orbit and you fall behind. The orbit line on the map is drawn from this maths, using your position and velocity at that instant.</p>
    <h3>6. WHAT IS FICTION</h3>
    <p>The drives. A real ship has to throw mass out the back and can change its speed by only a few kilometres per second in total. The Windward's drive pushes at 5 m/s² for as long as you like, and a drop-ship climbs on a gravity drive with no flame at all. That is the one large liberty this game takes: the orbits are real and the engines are from the story.</p>
    <p>The Interloper is story too. The game shows it and tells its pass, but it is not yet a body in the gravity model. The Earth is treated as a perfect sphere.</p>
    <p class="small">Sources: JPL Horizons and DE440 for positions and masses; H. Yoshida, "Construction of higher order symplectic integrators", Physics Letters A 150 (1990). The code for all of this is in the game's physics folder and is open to read.</p>
  </div>`;
}

/** The About Ex Uno page: what the universe is, where this fan game sits in it, and links out to the official site.
 * The art is our own original line work (no Ex Uno artwork is copied), and the links open the real Ex Uno pages. */
export function aboutHtml() {
  const a = (href, text) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  const iceWorld = `<svg viewBox="0 0 420 160" class="plate" role="img" aria-label="A frozen world and a dark visitor">
    <circle cx="70" cy="22" r="1" fill="#fff" opacity=".6"/><circle cx="150" cy="14" r="1.1" fill="#fff" opacity=".5"/><circle cx="250" cy="20" r="1" fill="#fff" opacity=".5"/><circle cx="380" cy="30" r="1.2" fill="#fff" opacity=".6"/><circle cx="40" cy="120" r="1" fill="#fff" opacity=".4"/><circle cx="395" cy="120" r="1" fill="#fff" opacity=".5"/>
    <circle cx="140" cy="85" r="58" fill="rgba(53,245,208,.05)" stroke="var(--teal)" stroke-width="1.5"/>
    <path d="M112 44 A58 58 0 0 1 168 44" fill="none" stroke="#e8fffb" stroke-width="3" opacity=".85"/>
    <path d="M112 126 A58 58 0 0 0 168 126" fill="none" stroke="#e8fffb" stroke-width="3" opacity=".85"/>
    <path d="M140 27 A42 58 0 0 0 140 143" fill="none" stroke="#fff" stroke-width="1" opacity=".25"/>
    <path d="M86 70 Q140 62 194 70 M84 100 Q140 108 196 100" fill="none" stroke="var(--teal)" stroke-width="1" opacity=".35"/>
    <circle cx="334" cy="52" r="34" fill="none" stroke="var(--warm)" stroke-width="1" opacity=".25"/>
    <circle cx="334" cy="52" r="24" fill="#070d10" stroke="var(--warm)" stroke-width="1.5"/>
    <path d="M300 66 L206 92" stroke="var(--warm)" stroke-width="1.2" stroke-dasharray="2 6" opacity=".6"/>
  </svg>`;
  const dropShip = `<svg viewBox="0 0 420 150" class="plate" role="img" aria-label="A drop-ship on its gravity drive">
    <circle cx="60" cy="24" r="1" fill="#fff" opacity=".5"/><circle cx="360" cy="18" r="1.1" fill="#fff" opacity=".6"/><circle cx="300" cy="34" r="1" fill="#fff" opacity=".4"/><circle cx="110" cy="30" r="1" fill="#fff" opacity=".45"/>
    <ellipse cx="210" cy="112" rx="78" ry="9" fill="var(--teal)" opacity=".14"/>
    <ellipse cx="210" cy="112" rx="44" ry="5" fill="var(--teal)" opacity=".22"/>
    <path d="M118 72 Q180 50 262 60 Q306 64 316 80 Q306 96 262 100 Q180 108 118 86 Z" fill="rgba(53,245,208,.06)" stroke="var(--teal)" stroke-width="1.5"/>
    <path d="M150 70 Q210 62 262 68 M150 88 Q210 96 262 90" fill="none" stroke="var(--teal)" stroke-width="1" opacity=".4"/>
    <circle cx="290" cy="79" r="6" fill="none" stroke="var(--teal)" stroke-width="1.3"/>
    <path d="M118 72 L104 66 M118 86 L104 92" stroke="var(--teal)" stroke-width="1.3"/>
  </svg>`;
  return `<div class="eyebrow">THE UNIVERSE</div><h2>Ex Uno</h2>
    <p class="lead">Ex Uno is an open, fan-driven cinematic universe &mdash; a shared future history that a whole community helps tell. In its own words, "the future of sci-fi starts here."</p>
    <figure class="about-art">${iceWorld}<figcaption>Our own picture of the Noah Protocol's sky: a freezing Earth and the dark world drawing near. Original fan art drawn for this game, not Ex Uno artwork.</figcaption></figure>
    <p>The idea is a universe that belongs to the people who build it. A fixed spine of events runs through the century, and storytellers add their own pieces around it &mdash; films, comics, games &mdash; while keeping what they make. <b>Ex Uno: The Noah Protocol</b> is one of those pieces: an interactive story set in the years when the Earth is lost, built to sit alongside that spine. Where the published story does not yet settle a detail, we mark our version a placeholder rather than invent canon.</p>
    <figure class="about-art">${dropShip}<figcaption>A drop-ship riding its gravity drive, no flame beneath it. Our own design, in the spirit of the setting.</figcaption></figure>
    <div class="eyebrow">FIND EX UNO</div>
    <div class="links">
      ${a('https://www.ex-uno.com', 'The official Ex Uno site')}
      ${a('https://www.ex-uno.com/universe', 'The Universe')}
      ${a('https://www.ex-uno.com/movement', 'How the shared story works')}
      ${a('https://www.ex-uno.com/mythmakers', 'Become a Myth Maker')}
    </div>
    <div class="eyebrow">THE COMMUNITY</div>
    <div class="links">
      ${a('https://discord.gg/Qxt8FfESYv', 'Discord')}
      ${a('https://www.youtube.com/@ex-uno', 'YouTube')}
      ${a('https://www.instagram.com/exunocommunitas/', 'Instagram')}
      ${a('https://www.facebook.com/exunocommunitas', 'Facebook')}
    </div>
    <p class="small">This game is unofficial and fan-made, and is not endorsed by Ex Uno's creators. Ex Uno, its names and its story belong to Jon Hill. Every ship, person, place and number here is a placeholder invented for this game, not Ex Uno canon.</p>`;
}

/** The fleet codex: every craft that flies in the evacuation, drawn live from the game's own engine.
 *  `m` is the BUILDERS key, so the gallery turns the very ships the game builds — no pictures to drift. */
export const FLEET = [
  { m: 'carrier', name: 'RSN Windward', tag: 'YOUR COMMAND · CARRIER-TRANSPORT',
    desc: 'A Royal Space Navy carrier-transport: long-hulled and heavily plated, twin gravity rings aft and a hangar deck amidships. She is slow to turn and hard to kill, built to hold thousands and the small craft that serve them, with automated point-defense turrets (PDCs) and an emergency afterburner surge.',
    caps: [
      ['Dimensions & Hull', '400 m · 4,000 hull'],
      ['Defense', 'Automated PDCs (2.8 km range vs. missiles & rubble)'],
      ['Propulsion', '5.0 m/s² main drive · 2.0× Afterburner Boost (Shift)'],
      ['Hangar & Command', '3× Swifts / Tugs (L) · Helm (1/2/3) · Escorts (4/5/6)'],
    ],
    role: 'The ship you command, from her first flight out of Meridian Yard in 2089 to the last departure in 2097. Every mission begins and ends on her deck, and her PDCs shred incoming missiles and rubble.' },
  { m: 'cruiser', name: 'RSN Halcyon', tag: 'ESCORT · ROYAL SPACE NAVY CRUISER',
    desc: 'A warship, not a transport: an armoured spine, long-range forward batteries, automated point-defense turrets, and a citadel of sensor masts. Where the Windward carries people, the Halcyon carries the fight to anything that threatens them.',
    caps: [
      ['Dimensions & Hull', '320 m · 6,000 hull'],
      ['Primary Weapons', 'Long-range forward batteries (8.0 km reach)'],
      ['Defense', 'Automated PDCs (2.6 km range vs. missiles & rubble)'],
      ['Tactical Orders', 'Obeys Cover (4), Attack (5), and Hold (6)'],
    ],
    role: "Captain Ilse Sorensen's ship, flying Royal Space Navy colours though no order has reached her in a year. She stands between the lifts and the Apex raiders, obeying your tactical Cover, Attack, or Hold orders." },
  { m: 'ark', name: 'The Ark', tag: 'THE GOAL · DEEP-SPACE ARK',
    desc: 'The largest thing people have ever built off the Earth: a hull kilometres long, meant to carry a share of the Human Remnant away from a dying Sun. Everything the yard does is in service of filling her.',
    caps: [
      ['Dimensions & Hull', '1,300 m · 9,000 hull'],
      ['Passenger Capacity', '40,000 berths per ark'],
      ['Mission', 'Deep-space departure on 10 August 2097'],
    ],
    role: 'Built at the Ark Yard across the years of the Freeze. When she sails on 10 August 2097, the people aboard are the ones who were given a seat.' },
  { m: 'yard', name: 'Ark Yard', tag: 'WHERE SHE IS BUILT · ORBITAL SHIPYARD',
    desc: "A lattice of docks, spines and tanks at the Earth–Moon L5 point, lit by work lamps and drive glow. Water hauled from the Moon's south pole and metal from the old fleets become ark here.",
    caps: [
      ['Span & Orbit', '1,500 m · Earth–Moon L5 Lagrange point'],
      ['Facilities', 'Keel assembly spines, lunar-ice tanks, drydocks'],
      ['Production', '50 arks fed by lunar south-pole water'],
    ],
    role: "The heart of the Noah Protocol's effort, and a thing worth defending: three unknown ships once closed on it out of the dark." },
  { m: 'station', name: 'Orbital terminal', tag: 'WHERE PEOPLE GATHER · TRANSFER STATION',
    desc: 'A ringed station over the frozen coast, braced trusses and a thick docking spindle, where drop-ships from the surface meet the ships that carry people out.',
    caps: [
      ['Diameter & Orbit', '520 m · Low Earth Orbit transfer hub'],
      ['Docking', 'Rotating habitat ring & GEM drop-ship arms'],
      ['Role', 'Manifest screening & orbital passenger transfer'],
    ],
    role: 'The last stop before the long climb. The sealed lists are checked here; who boards and who is turned back is decided on this deck.' },
  { m: 'lifter', name: 'Drop-ship', tag: 'UP FROM THE ICE · GEM DROP-SHIP',
    desc: 'A broad, blunt lifting body that rides a gravity drive with no flame beneath it, climbing from the surface on a cushion of bent space. Rugged and plain, built to be flown again within the hour.',
    caps: [
      ['Dimensions & Hull', '120 m · 400 hull'],
      ['Passenger Capacity', '800 berths (up to 1,000 overloaded)'],
      ['Propulsion', 'GEM gravity drive (flame-free climb, 900 m/s manual)'],
    ],
    role: 'The craft that brings people up from the freezing coast to the terminal. You escort convoys of them through storms and raider passes.' },
  { m: 'interceptor', name: 'Interceptor', tag: 'YOUR FIGHTER · SHORT-RANGE INTERCEPTOR',
    desc: "A small, fast single-seat craft launched from the Windward's hangar, almost all engine and gun behind a thin armoured nose. Armed with rapid-fire cannons, 6 lock-on guided missiles (G), 8 decoy flares (C), and an afterburner boost (Shift).",
    caps: [
      ['Dimensions & Hull', '18 m · 100 hull (auto-repairs out of fire)'],
      ['Weapons', 'Rapid cannon (Space) · 6× Guided Missiles (G, 6.5 km)'],
      ['Countermeasures', '8× Decoy Flares (C) vs. enemy missile locks'],
      ['Flight Systems', '60 m/s² drive · 2.2× Boost (Shift) · Assist (V) · Mouse Aim (Y)'],
    ],
    role: 'Your own hands on the controls in a battle, and your wingman escort in fleet engagements. When raiders close on the yard or a convoy, you launch ahead of the Windward and break up what you can.' },
  { m: 'raider', name: 'Apex raider', tag: 'THE ENEMY · APEX RAIDER',
    desc: 'Lean, scarred and lopsided, cobbled from salvage and bad intent. It does not carry people; it takes from those who do. Weathered armour, exposed cannons, and salvage-rigged guided missiles on a hull that has already seen too much war.',
    caps: [
      ['Dimensions & Hull', '40 m · 300 hull (breaks off below 30%)'],
      ['Weapons', 'Heavy cannons · 2× Guided Missiles (4.2 km launch)'],
      ['Tactics', 'Pack approach, evasive jinks, close-range duels'],
    ],
    role: 'The ships of the Apex War, striking at the lifts and the yard through 2095 to 2097. Their missile salvos force you to rely on Windward PDCs, decoy flares, and afterburner dodges.' },
];

/** The fleet page shell. The selector and live viewer are wired in main.js (fleetScreen). */
export function fleetHtml() {
  const first = FLEET[0];
  const chips = FLEET.map((f, i) =>
    `<button class="fleet-chip${i === 0 ? ' on' : ''}" data-i="${i}" data-m="${f.m}">${esc(f.name)}</button>`).join('');
  const caps = FLEET.map((f, i) =>
    `<div class="fleet-entry${i === 0 ? ' on' : ''}" data-i="${i}">
      <div class="eyebrow">${esc(f.tag)}</div>
      <div class="fleet-name">${esc(f.name)}</div>
      <p>${esc(f.desc)}</p>
      ${f.caps ? `<div class="eyebrow">CAPABILITIES</div><div class="fleet-specs">${f.caps.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>` : ''}
      <div class="eyebrow">WHY IT MATTERS</div>
      <p>${esc(f.role)}</p>
    </div>`).join('');
  return `<div class="eyebrow">THE FLEET</div><h2>Ships of the Noah Protocol</h2>
    <p class="lead">Every craft that flies in the evacuation, turned in the light by the game's own engine. Pick a ship to see it.</p>
    <div class="fleet-view"><iframe id="fleet-frame" title="A rotating view of the selected ship" src="models.html?m=${first.m}&spin=1&zoom=1.05&yaw=0.7&pitch=0.26"></iframe></div>
    <div class="fleet-pick">${chips}</div>
    <div class="fleet-cap">${caps}</div>
    <p class="small">Every ship here is drawn live by the game, not a saved picture. All designs are original fan art made for this game in the spirit of the setting, not Ex Uno artwork. This game is unofficial and fan-made, not endorsed by Ex Uno's creators; Ex Uno, its names and its story belong to Jon Hill, and every ship, person, place and number here is a placeholder, not canon.</p>`;
}
