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
    diagram: `<svg viewBox="0 0 360 175" aria-label="Windward PDC dome, hangar launch, and escort control diagram">
      <circle cx="155" cy="92" r="68" fill="rgba(53,245,208,0.05)" stroke="#35f5d0" stroke-dasharray="4 3"/>
      <text x="155" y="18" fill="#35f5d0" font-size="9" font-family="monospace" text-anchor="middle">PDC DOME (2.8 km)</text>
      <rect x="112" y="84" width="86" height="16" rx="4" fill="rgba(53,245,208,0.22)" stroke="#35f5d0" stroke-width="1.5"/>
      <text x="155" y="95" fill="#fff" font-size="9" font-family="monospace" text-anchor="middle">WINDWARD</text>
      <path d="M155 100 L155 142" stroke="#ffc98a" stroke-width="1.5" stroke-dasharray="3 2"/>
      <polygon points="155,148 151,140 159,140" fill="#ffc98a"/>
      <text x="163" y="138" fill="#ffc98a" font-size="9" font-family="monospace">[L] LAUNCH SWIFT</text>
      <path d="M46 52 L112 76" stroke="#ff6a3a" stroke-width="1.5"/>
      <line x1="126" y1="84" x2="78" y2="63" stroke="#7dffe6" stroke-width="1.5" stroke-dasharray="2 2"/>
      <circle cx="78" cy="63" r="4" fill="#ff6a3a"/>
      <text x="20" y="45" fill="#ff6a3a" font-size="9" font-family="monospace">INCOMING MISSILE</text>
      <path d="M198 92 L255 92" stroke="#35f5d0" stroke-width="2"/>
      <text x="260" y="88" fill="#35f5d0" font-size="9" font-family="monospace">[W/S] + [SHIFT]</text>
      <text x="260" y="100" fill="#d8f4ee" font-size="8.5" font-family="monospace">2.0× SURGE</text>
      <text x="14" y="164" fill="#d8f4ee" font-size="8.5" font-family="monospace">[1] TARGET  [2] BRAKE  [3] PROGRADE  ·  [4/5/6] ESCORTS</text>
    </svg>`,
    setup: [
      '<b>Set Attitude:</b> Press <b>1</b> (face target), <b>2</b> (retrograde to brake), or <b>3</b> (prograde), or steer manually with <b>A/D</b> and arrows.',
      '<b>Thrust &amp; Surge:</b> Use <b>W/S</b> (or <b>Z/X</b>) to set drive, and hold <b>Shift</b> for a 2.0× emergency boost.',
      '<b>Launch &amp; Defend:</b> Press <b>L</b> when cleared to launch a Swift. Windward PDCs automatically shoot down incoming missiles and small rubble on a collision course; big chunks you still fly around.',
      '<b>Command Escorts:</b> Press <b>4</b> (Cover convoy), <b>5</b> (Attack raiders), or <b>6</b> (Hold fire) anytime.',
    ],
    caps: [
      ['Dimensions & Hull', '400 m · 4,000 hull'],
      ['Defense', 'Automated PDCs (2.8 km range vs. missiles & rubble)'],
      ['Propulsion', '5.0 m/s² main drive · 2.0× Afterburner Boost (Shift)'],
      ['Hangar & Command', '3× Swifts / Tugs (L) · Helm (1/2/3) · Escorts (4/5/6)'],
    ],
    role: 'The ship you command, from her first flight out of Meridian Yard in 2089 to the last departure in 2097. Every mission begins and ends on her deck, and her PDCs shred incoming missiles and small rubble.' },
  { m: 'cruiser', name: 'RSN Halcyon', tag: 'ESCORT · ROYAL SPACE NAVY CRUISER',
    desc: 'A warship, not a transport: an armoured spine, long-range forward batteries, automated point-defense turrets, and a citadel of sensor masts. Where the Windward carries people, the Halcyon carries the fight to anything that threatens them.',
    diagram: `<svg viewBox="0 0 360 175" aria-label="Halcyon 8 km battery cone and escort modes diagram">
      <polygon points="105,88 300,45 300,131" fill="rgba(53,245,208,0.08)" stroke="#35f5d0" stroke-dasharray="4 3"/>
      <circle cx="95" cy="88" r="46" fill="none" stroke="#7dffe6" stroke-dasharray="2 3"/>
      <rect x="64" y="81" width="62" height="14" rx="3" fill="rgba(53,245,208,0.25)" stroke="#35f5d0" stroke-width="1.5"/>
      <text x="95" y="91" fill="#fff" font-size="8.5" font-family="monospace" text-anchor="middle">HALCYON</text>
      <text x="210" y="64" fill="#35f5d0" font-size="9" font-family="monospace">FORWARD BATTERIES (8 km)</text>
      <text x="95" y="34" fill="#7dffe6" font-size="8.5" font-family="monospace" text-anchor="middle">PDCs (2.6 km)</text>
      <circle cx="290" cy="88" r="7" fill="#ff6a3a"/>
      <text x="290" y="108" fill="#ff6a3a" font-size="8.5" font-family="monospace" text-anchor="middle">RAIDER</text>
      <text x="14" y="160" fill="#ffc98a" font-size="9" font-family="monospace">[4] COVER CONVOY   [5] ATTACK RAIDERS   [6] HOLD FIRE</text>
    </svg>`,
    setup: [
      '<b>Cover Mode (4):</b> Halcyon prioritizes raiders closest to the Windward or civilian lifters.',
      '<b>Attack Mode (5):</b> Halcyon engages your selected target or the nearest active raider.',
      '<b>Hold Fire (6):</b> Halcyon holds formation and ceases offensive fire (useful during truces or parleys).',
      '<b>Automated Defense:</b> Her 2.6 km PDCs automatically intercept enemy missiles.',
    ],
    caps: [
      ['Dimensions & Hull', '320 m · 6,000 hull'],
      ['Primary Weapons', 'Long-range forward batteries (8.0 km reach)'],
      ['Defense', 'Automated PDCs (2.6 km range vs. missiles & rubble)'],
      ['Tactical Orders', 'Obeys Cover (4), Attack (5), and Hold (6)'],
    ],
    role: "Captain Ilse Sorensen's ship, flying Royal Space Navy colours though no order has reached her in a year. She stands between the lifts and the Apex raiders, obeying your tactical Cover, Attack, or Hold orders." },
  { m: 'ark', name: 'The Ark', tag: 'THE GOAL · DEEP-SPACE ARK',
    desc: 'The largest thing people have ever built off the Earth: a hull kilometres long, meant to carry a share of the Human Remnant away from a dying Sun. Everything the yard does is in service of filling her.',
    diagram: `<svg viewBox="0 0 360 175" aria-label="Ark One assembly and departure burn diagram">
      <rect x="44" y="72" width="176" height="28" rx="6" fill="rgba(53,245,208,0.16)" stroke="#35f5d0" stroke-width="1.5"/>
      <text x="132" y="89" fill="#fff" font-size="10" font-family="monospace" text-anchor="middle">ARK ONE (1,300 m · 40,000 BERTHS)</text>
      <path d="M220 86 L310 86" stroke="#ffc98a" stroke-width="2.5"/>
      <polygon points="318,86 308,81 308,91" fill="#ffc98a"/>
      <text x="268" y="74" fill="#ffc98a" font-size="9" font-family="monospace" text-anchor="middle">DEPARTURE BURN</text>
      <path d="M90 36 L112 68" stroke="#7dffe6" stroke-dasharray="3 2"/>
      <text x="90" y="28" fill="#7dffe6" font-size="8.5" font-family="monospace" text-anchor="middle">PASSENGER SHUTTLES</text>
      <text x="180" y="148" fill="#d8f4ee" font-size="9" font-family="monospace" text-anchor="middle">ESCORT WITHIN 3 km DURING FIRST BURN &amp; DEPARTURE</text>
    </svg>`,
    setup: [
      '<b>Escort Formation:</b> Stay within station-keeping range during Ark One’s test burn and departure.',
      '<b>Protect Berthings:</b> Intercept raiders before they strike passenger pods or transfer barges.',
      '<b>Departure Window:</b> Answer final crew &amp; manifest choices before the 10 August 2097 burn.',
    ],
    caps: [
      ['Dimensions & Hull', '1,300 m · 9,000 hull'],
      ['Passenger Capacity', '40,000 berths per ark'],
      ['Mission', 'Deep-space departure on 10 August 2097'],
    ],
    role: 'Built at the Ark Yard across the years of the Freeze. When she sails on 10 August 2097, the people aboard are the ones who were given a seat.' },
  { m: 'yard', name: 'Ark Yard', tag: 'WHERE SHE IS BUILT · ORBITAL SHIPYARD',
    desc: "A lattice of docks, spines and tanks at the Earth–Moon L5 point, lit by work lamps and drive glow. Water hauled from the Moon's south pole and metal from the old fleets become ark here.",
    diagram: `<svg viewBox="0 0 360 175" aria-label="Earth-Moon L5 Ark Yard and lunar ice supply diagram">
      <circle cx="70" cy="95" r="22" fill="rgba(216,244,238,0.18)" stroke="#d8f4ee"/>
      <text x="70" y="132" fill="#d8f4ee" font-size="9" font-family="monospace" text-anchor="middle">MOON</text>
      <path d="M95 88 Q185 45 268 88" fill="none" stroke="#35f5d0" stroke-dasharray="4 3"/>
      <text x="182" y="54" fill="#35f5d0" font-size="9" font-family="monospace" text-anchor="middle">60° BEHIND (L5) · ICE &amp; KEELS</text>
      <rect x="250" y="74" width="66" height="28" rx="4" fill="rgba(255,201,138,0.18)" stroke="#ffc98a"/>
      <text x="283" y="91" fill="#fff" font-size="9" font-family="monospace" text-anchor="middle">ARK YARD</text>
      <text x="180" y="156" fill="#d8f4ee" font-size="8.5" font-family="monospace" text-anchor="middle">STAKE BEACONS · HAUL LUNAR ICE · DEFEND FROM RAIDERS</text>
    </svg>`,
    setup: [
      '<b>Stake the Point:</b> Fly the tug to each corner buoy to mark the L5 yard boundaries.',
      '<b>Deliver Ice &amp; Keels:</b> Match velocity gently with ice pods or keel sections so the tug grapple latches.',
      '<b>Hold the Perimeter:</b> Launch interceptors when raiders approach the yard’s water tanks.',
    ],
    caps: [
      ['Span & Orbit', '1,500 m · Earth–Moon L5 Lagrange point'],
      ['Facilities', 'Keel assembly spines, lunar-ice tanks, drydocks'],
      ['Production', '50 arks fed by lunar south-pole water'],
    ],
    role: "The heart of the Noah Protocol's effort, and a thing worth defending: three unknown ships once closed on it out of the dark." },
  { m: 'station', name: 'Orbital terminal', tag: 'WHERE PEOPLE GATHER · TRANSFER STATION',
    desc: 'A ringed station over the frozen coast, braced trusses and a thick docking spindle, where drop-ships from the surface meet the ships that carry people out.',
    diagram: `<svg viewBox="0 0 360 175" aria-label="Orbital terminal docking arm and drop-ship transfer diagram">
      <circle cx="180" cy="82" r="42" fill="rgba(53,245,208,0.08)" stroke="#35f5d0" stroke-width="1.5"/>
      <circle cx="180" cy="82" r="14" fill="rgba(53,245,208,0.22)" stroke="#35f5d0"/>
      <text x="180" y="30" fill="#35f5d0" font-size="9" font-family="monospace" text-anchor="middle">ROTATING TRANSFER RING (520 m)</text>
      <path d="M62 128 L160 88" stroke="#ffc98a" stroke-width="1.5" stroke-dasharray="3 2"/>
      <polygon points="165,86 156,85 160,92" fill="#ffc98a"/>
      <text x="78" y="146" fill="#ffc98a" font-size="8.5" font-family="monospace" text-anchor="middle">DOCKING APPROACH (&lt; 8 m/s)</text>
      <text x="278" y="146" fill="#d8f4ee" font-size="8.5" font-family="monospace" text-anchor="middle">MANIFEST &amp; BERTHING</text>
    </svg>`,
    setup: [
      '<b>Approach Corridor:</b> Match orbital speed with the terminal spindle (&lt; 8 m/s relative).',
      '<b>Hold Station:</b> Use <b>1</b> (face target) and <b>2</b> (brake) on Windward or <b>A/D/R/F</b> RCS on small craft.',
      '<b>Defend Approach:</b> Keep raiders and debris clear of the unshuttered docking arms.',
    ],
    caps: [
      ['Diameter & Orbit', '520 m · Low Earth Orbit transfer hub'],
      ['Docking', 'Rotating habitat ring & GEM drop-ship arms'],
      ['Role', 'Manifest screening & orbital passenger transfer'],
    ],
    role: 'The last stop before the long climb. The sealed lists are checked here; who boards and who is turned back is decided on this deck.' },
  { m: 'lifter', name: 'Drop-ship', tag: 'UP FROM THE ICE · GEM DROP-SHIP',
    desc: 'A broad, blunt lifting body that rides a gravity drive with no flame beneath it, climbing from the surface on a cushion of bent space. Rugged and plain, built to be flown again within the hour.',
    diagram: `<svg viewBox="0 0 360 175" aria-label="GEM drop-ship surface-to-orbit climb and manual docking diagram">
      <path d="M28 145 Q180 120 332 145" fill="none" stroke="#35f5d0" stroke-opacity="0.45"/>
      <path d="M64 132 Q130 72 252 62" fill="none" stroke="#ffc98a" stroke-width="2" stroke-dasharray="4 2"/>
      <polygon points="258,61 248,57 249,66" fill="#ffc98a"/>
      <rect x="262" y="50" width="52" height="22" rx="4" fill="rgba(53,245,208,0.2)" stroke="#35f5d0"/>
      <text x="288" y="64" fill="#fff" font-size="8.5" font-family="monospace" text-anchor="middle">TERMINAL</text>
      <text x="128" y="64" fill="#ffc98a" font-size="9" font-family="monospace" text-anchor="middle">GEM GRAVITY CLIMB</text>
      <text x="180" y="162" fill="#d8f4ee" font-size="8.5" font-family="monospace" text-anchor="middle">MANUAL HELM: MATCH TERMINAL SPEED (&lt; 8 m/s) AT DOCKING ARM</text>
    </svg>`,
    setup: [
      '<b>Escort Mode:</b> Keep raiders off climbing lifters and set escorts to <b>4</b> (Cover convoy).',
      '<b>Manual Flight (Act III):</b> Use mouse or arrows to aim, <b>W/S</b> for climb speed, and <b>A/D/R/F</b> to align with the docking arm.',
      '<b>Final Clamps:</b> Slow to under 8 m/s within 45 m of the docking port so clamps latch cleanly.',
    ],
    caps: [
      ['Dimensions & Hull', '120 m · 400 hull'],
      ['Passenger Capacity', '800 berths (up to 1,000 overloaded)'],
      ['Propulsion', 'GEM gravity drive (flame-free climb, 900 m/s manual)'],
    ],
    role: 'The craft that brings people up from the freezing coast to the terminal. You escort convoys of them through storms and raider passes.' },
  { m: 'interceptor', name: 'Interceptor', tag: 'YOUR FIGHTER · SHORT-RANGE INTERCEPTOR',
    desc: "A small, fast single-seat craft launched from the Windward's hangar, almost all engine and gun behind a thin armoured nose. Armed with rapid-fire cannons, 6 lock-on guided missiles (G), 8 decoy flares (C), and an afterburner boost (Shift).",
    diagram: `<svg viewBox="0 0 360 175" aria-label="Interceptor mouse ring, missile lock, boost, and flare diagram">
      <circle cx="78" cy="82" r="34" fill="rgba(53,245,208,0.05)" stroke="rgba(53,245,208,0.4)"/>
      <circle cx="78" cy="82" r="10" fill="none" stroke="#35f5d0" stroke-width="1.5"/>
      <line x1="78" y1="82" x2="98" y2="68" stroke="#ffc98a" stroke-width="1.5"/>
      <circle cx="98" cy="68" r="3" fill="#ffc98a"/>
      <text x="78" y="132" fill="#35f5d0" font-size="8.5" font-family="monospace" text-anchor="middle">CENTER RING: STRAIGHT</text>
      <text x="78" y="144" fill="#d8f4ee" font-size="8" font-family="monospace" text-anchor="middle">[Y] MOUSE AIM ON/OFF</text>
      <circle cx="248" cy="70" r="24" fill="none" stroke="#ff6a3a" stroke-width="1.8" stroke-dasharray="6 2"/>
      <text x="248" y="73" fill="#ff6a3a" font-size="9" font-family="monospace" text-anchor="middle">LOCK · G</text>
      <line x1="142" y1="80" x2="216" y2="72" stroke="#35f5d0" stroke-width="2"/>
      <text x="248" y="114" fill="#ffc98a" font-size="8.5" font-family="monospace" text-anchor="middle">[C] FLARES DECOY LOCKS</text>
      <text x="248" y="128" fill="#35f5d0" font-size="8.5" font-family="monospace" text-anchor="middle">[SHIFT] 2.2× BOOST</text>
      <text x="180" y="164" fill="#d8f4ee" font-size="8.5" font-family="monospace" text-anchor="middle">[SPACE / CLICK] GUN  ·  [T / TAB] TARGET  ·  [V] ASSIST</text>
    </svg>`,
    setup: [
      '<b>Steer Smoothly:</b> Keep the cursor inside the center ring to fly straight; move outside it to turn (or use Arrow keys / press <b>Y</b> to toggle Mouse Aim).',
      '<b>Lock &amp; Fire Missiles:</b> Target a raider (<b>T</b>), hold your nose near it for 1s until the red <b>LOCK · G</b> ring fills, then press <b>G</b>.',
      '<b>Evade &amp; Boost:</b> Press <b>C</b> to pop 3 decoy flares when a red missile diamond closes in, and hold <b>Shift</b> for a 2.2× boost.',
      '<b>Return to Hangar:</b> Fly within 140 m of the Windward’s hangar approach at &lt; 45 m/s to dock automatically.',
    ],
    caps: [
      ['Dimensions & Hull', '18 m · 100 hull (auto-repairs out of fire)'],
      ['Weapons', 'Rapid cannon (Space) · 6× Guided Missiles (G, 6.5 km)'],
      ['Countermeasures', '8× Decoy Flares (C) vs. enemy missile locks'],
      ['Flight Systems', '60 m/s² drive · 2.2× Boost (Shift) · Assist (V) · Mouse Aim (Y)'],
    ],
    role: 'Your own hands on the controls in a battle, and your wingman escort in fleet engagements. When raiders close on the yard or a convoy, you launch ahead of the Windward and break up what you can.' },
  { m: 'raider', name: 'Apex raider', tag: 'THE ENEMY · APEX RAIDER',
    desc: 'Lean, scarred and lopsided, cobbled from salvage and bad intent. It does not carry people; it takes from those who do. Weathered armour, exposed cannons, and salvage-rigged guided missiles on a hull that has already seen too much war.',
    diagram: `<svg viewBox="0 0 360 175" aria-label="Apex raider attack pass, missile launch, and break-off diagram">
      <polygon points="74,78 96,70 96,86" fill="#ff6a3a"/>
      <text x="85" y="60" fill="#ff6a3a" font-size="8.5" font-family="monospace" text-anchor="middle">RAIDER</text>
      <path d="M98 78 L195 78" stroke="#ff6a3a" stroke-width="1.5" stroke-dasharray="4 3"/>
      <text x="148" y="70" fill="#ffc98a" font-size="8.5" font-family="monospace" text-anchor="middle">MISSILE (4.2 km)</text>
      <rect x="208" y="68" width="54" height="20" rx="3" fill="rgba(53,245,208,0.2)" stroke="#35f5d0"/>
      <text x="235" y="81" fill="#fff" font-size="8" font-family="monospace" text-anchor="middle">TARGET</text>
      <path d="M180 95 Q150 132 70 136" fill="none" stroke="#7dffe6" stroke-dasharray="3 2"/>
      <text x="180" y="148" fill="#7dffe6" font-size="8.5" font-family="monospace" text-anchor="middle">BELOW 30% HULL: BREAKS OFF &amp; FLEES</text>
    </svg>`,
    setup: [
      '<b>Lead Your Shots:</b> Aim at the round lead reticle ahead of the raider once within 1.6 km.',
      '<b>Counter Missiles:</b> Watch for the red diamond alert and Lt. Reyes’s warning — press <b>C</b> for flares or let Windward PDCs intercept.',
      '<b>Break Their Morale:</b> Dropping a raider below 30% hull forces it to break off and flee.',
    ],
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
      ${f.diagram || f.setup ? `<div class="eyebrow">HOW TO OPERATE &amp; SET UP</div><div class="fleet-guide">${f.diagram ? `<div class="fleet-diagram">${f.diagram}</div>` : ''}${f.setup ? `<ol class="fleet-setup">${f.setup.map(s => `<li>${s}</li>`).join('')}</ol>` : ''}</div>` : ''}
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
