# The Noah Protocol: flying the lifts

Unofficial and fan-made. Everything named here that is not on ex-uno.com is a placeholder for the Ex Uno team to
keep, change or replace.

Since 6 December 2026 the game is built around real space flight. The player is the pilot of Kourou's light lifter.
The page the game opens on, Lift Operations, keeps the campaign; each lift is flown on the flight page, which is
the engine in `engine/` with this game's layer on top. The review desk (`DESK.md`) is kept as its own game beside
it, one link away.

## What the player does

1. **Lift Operations** (`/`). The date, the days until the fleet leaves on 10 August 2097, how many people are
   aboard the fleet, and the load the lifter is cleared to carry. The lift on the pad shows who is aboard and asks
   how much of it the player wants to fly.
2. **The flight** (`/flight/?np=...`). A 3D flight with real orbital mechanics. It ends docked, lost or aborted.
3. **Back at Lift Operations** the result goes in the flight log, the calendar moves on, and the next lift is on
   the pad. After the last window the page shows the end report.

### The three lifts

| Lift | Starts | The player flies | About |
| --- | --- | --- | --- |
| Final approach (`np=dock`) | in orbit, 120 m from the ship | the docking | 3 min |
| The chase (`np=rendezvous`) | in a 100 km orbit, behind and below the ship | the meeting, then the docking | 8 min |
| The whole lift (`np=lift`) | on the pad at Kourou | ascent, meeting, docking | 15 min |

They unlock in that order, so a new player learns the gentlest part first. The first lift of a campaign is a proving
flight with an empty cabin: nobody can be lost while learning to dock.

### Guidance, and flying by hand

One large button offers the guidance program that fits the step the lifter is in: fly the ascent, fly to the ship,
dock. Pressing it again hands the controls back. The programs are the engine's own autopilots
(`engine/js/core/autopilot.js`: `ascentProgram`, `rendezvous`, `dockingApproach`), the same ones the unit tests use
to prove each lift can be flown.

The mission card always says, in a sentence or two, what to do now by hand. Inside 300 m it also shows a docking
aid: a box with a dot where the ship's ring is, seen from the lifter's nose. Sliding toward the dot centres it. The
aid's wording follows the approach (slide, push forward, too fast, coast in) and warns when thruster gas runs low:
the gas is finite, and a lifter with none cannot dock.

Each step of a lift that the player flies without guidance raises the lifter's cleared load by 2 seats, from 40 up
to the cabin limit of 60. A lift can also be sent up on guidance alone from the pad page, with 10 seats left empty
for margin and nothing earned.

### Stakes

| Outcome | People | Calendar | Cleared load |
| --- | --- | --- | --- |
| Docked | everyone aboard reaches the fleet | 21 days to the next lift | +2 per step flown by hand |
| Aborted | nobody flies | 9 days | unchanged |
| Lost | everyone aboard is lost | 42 days (a replacement lifter) | back to 40 |

From 2 January to 10 August that is at most eleven lifts. The list has 520 names, so even a perfect campaign cannot
take everyone.

### On a phone

On a touch screen (or with `&touch=1`) the engine's desk of dials is replaced by the mission card, the guidance
button, the navball, and a strip of keys: Launch or Stage, throttle Full, +, −, Cut, Steer, RCS, SAS, Map, View,
and time warp. Steer opens two pads: Turn (pitch, yaw, roll) and Thrusters (slide and forward or back). Dragging on
the picture turns the camera.

Phone piloting has limits, and the game is honest about them: the ascent and the docking can be flown by thumb, but
planning the chase by hand needs the map, which is still the engine's desktop map. On a phone the chase is best
flown with guidance, and the steps either side of it by hand.

### Watch a lift

`/flight/?np=lift&auto=1` flies the whole lift on guidance with nothing to press, as a demo of the game. Nothing is
recorded for it.

## How it is built

| Path | What |
| --- | --- |
| `lifts/core/campaign.js` | The campaign: calendar, seats, what a result does, the end summary, the manifest. Pure. |
| `lifts/ui/lifts-app.js`, `lifts/css/lifts.css`, `lifts/index.html` | The Lift Operations page. Bundled to one file by `tools/bundle.mjs --page lifts`. |
| `engine/js/np/np.js`, `engine/css/exuno.css` | The flight page's layer: look, mission card, guidance button, touch controls, the result. |
| `engine/js/core/scenarios.js` (`NP_SCENARIOS`) | The three lifts. They are not on the engine's scenario picker. |
| `engine/js/ui/flight.js` | One addition: a rendezvous program on the guidance list. |
| `tools/build-site.mjs` (repository root) | Builds the site: `/` Lift Operations, `/flight/` the engine, `/desk/` the review desk. |

The two pages talk through the browser's storage only. The flight page writes
`exuno-np.flight.result.v1 = { mission, lift, seats, outcome, auto, used: { ascent, rendezvous, dock }, fuel, mono,
flightSeconds }` when a lift ends, and Lift Operations takes it once, if its lift number is the one on the pad.
The campaign is saved as `exuno-np.campaign.v1`.

Flight page address: `?np=dock|rendezvous|lift`, `&lift=N`, `&seats=N`, `&back=URL`, `&auto=1`, `&touch=1|0`.
Without `np` the flight page on the site goes back to Lift Operations.

### The engine underneath

`engine/` is a copy of Starwright (see `engine/PROVENANCE.md`). Its solar system is a small fictional one: the home
planet is 640 km in radius with a 72 km atmosphere, so orbital speed is about 2.2 km/s and a launch takes five
minutes. The flight page shows it as Earth, the Moon and the Sun, and says plainly that it is flown at about one
tenth scale. The fleet ship is the engine's small station core and the lifter its docking ferry, under this game's
names; the engine models the pilot's seat only, and the people aboard are the campaign's count.

Because the game is served from the same web origin as Starwright, every storage key in this copy of the engine was
renamed from `starwright.*` to `exuno-np.*`. A unit test on the built site guards that.

## Tests

- `scenarios/noah-protocol/tests/unit/lifts_campaign.test.js`: the campaign rules.
- `engine/tests/unit/np_missions.test.js`: each lift is built and flown to a docking by the guidance programs.
- `engine/tests/unit/np_layer.test.js`: phases, the guidance offered, the hints.
- `tests/unit/site.test.js`: the built site's three pages.
- `scenarios/noah-protocol/tests/e2e/lifts.mjs`: the whole site in a browser, on a phone and a desktop: intro, pad,
  a flight with touch controls and guidance, the result coming back, abort, a lost lifter, the end of the campaign.
  `LIFTS_FULL=1` also watches a whole lift from the pad to docking.

## Placeholders, for review

All of these are defaults, not decisions and not canon: the lifter's name (Lark L-11) and its 40 to 60 seats; the
ship (HRT Meridian) and its 150 km orbit; one lift every 21 days; 9 days after an abort and 42 after a loss; 2 seats
earned per step flown by hand; 10 seats left empty on guidance; 520 names on the list; the people on each manifest
(built from lists of common names, belonging to nobody); the one-line situation for each window; the wording of the
end reports; flying at one tenth scale; calling the engine's home planet Earth.

## Known limits

- The lifter and the ship are small: the engine's craft, not designs for a 40-seat lifter and a fleet ship.
- The planet's surface is the engine's own, not Earth's coastlines, and the pad is not a model of Kourou.
- The return flight and landing are not flown: the lifter's turnaround is the 21 days on the calendar.
- The desk and the lifts do not share people yet. The manifest is drawn for each lift; it does not come from the
  cases the desk approved.
- The chase by hand needs the engine's map, which is built for a desktop.
- All browser checks so far are in cloud Chromium.
