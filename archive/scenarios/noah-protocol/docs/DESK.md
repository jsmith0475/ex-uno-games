# The Noah Protocol: the dossier desk

Unofficial and fan-made, a work in progress; not an official Ex Uno release (see the repository README). The page is
served from GitHub Pages at the address in the README, rebuilt from `main`.

The game's core since 5 Dec 2026 (Jerry approved the turn): choosing people under a real clock. You are the review
officer at Lift Site 01, Kourou, from 2 January 2097 to the Second Great Cataclysm on 10 August 2097. Cases the
lists cannot settle cross your desk; every approve or deny is final; approved people wait in line for a seat. One run
is about 45 minutes at 1x (a game day is 12 seconds), different for every seed, and ends with who reached the fleet
and who was left. The Lift Operations console (`ui/`, `core/game.js`) is kept as it was; nothing was thrown away.

| Path | What |
| --- | --- |
| `desk/core/desk.js` | The rules, pure JS: clock, lifts from real windows, the line, cards, exposure, follow-ups, the end report |
| `desk/core/dossiers.js` | The people: 33 written case types, 3 cases that only come back, a routine generator; record checks |
| `desk/ui/desk-app.js`, `desk/css/desk.css`, `desk/index.html` | The page, phone first (Ex Uno archive theme over the screen kit) |
| `desk/core/flight.js`, `desk/ui/flight-view.js` | The optional flying moment: relative-motion physics (pure), and its screen |
| `desk/ui/tutorial.js` | The practice run: about five minutes, fixed cases, one coach instruction at a time |
| `desk/core/epilogue.js` | The ending: `deskEpilogue(desk)` picks a tone from what the player did and writes three to six sentences |
| `desk/core/history.js` | Past runs on this browser: pure helpers for the short history the title menu shows (at most 20) |
| `desk/ui/sound.js` | Sound, synthesised with Web Audio: room tone, stamps, card alert, launch rumble, lost-lift chord, end sting |
| `tools/bundle.mjs --page desk` (`npm run build:desk`) | One file: `.build/noah-protocol-desk/index.html`, opens from disk or on a phone |
| `core/rendezvous_nbody.js`, `core/nbody_table.js` | The n-body window provider and its propagated table (made by `tools/make_nbody_table.mjs`) |
| `tests/unit/desk_core.test.js` | Rules: seats from delta-v, finality, line order, expiry, checks, cards, overrun, a whole run, save/load |
| `tests/unit/desk_flight.test.js` | The flying moment: CW against the integrated equations, burns and fuel, docking tolerances, scripted good and reckless approaches; when it is offered and what it changes |
| `tests/unit/desk_followups.test.js` | Follow-ups: scheduled by the right choices, fire on their dates, survive save/load; the new case types; balance |
| `tests/unit/desk_epilogue.test.js` | Endings: play styles give different tones; overrun and heavy losses; history add, cap and parse; sound cues and no Web Audio in Node |
| `tests/e2e/desk.mjs` | Browser check, phone and desktop (`PW=<node_modules with playwright> node scenarios/noah-protocol/tests/e2e/desk.mjs`) |

## Where the physics is

Seat counts are not scripted. Each lift is planned in a real window from Kourou to a fleet ship's orbit, using the
rendezvous contract in `core/rendezvous.js`. Since 5 Dec 2026 the page uses the n-body provider
(`core/rendezvous_nbody.js`): each fleet ship's orbit is propagated numerically (Earth J2, the real Moon and Sun from
JPL Horizons) and the window is solved against where the ship really is; the lift itself still uses the stub's stated
allowances (ascent loss, parking orbit, phasing, Hohmann, docking trim). `index.html?provider=stub` plays the same desk
on the analytic stub (rotating Earth, first-order J2). The difference is mostly second-order J2, which the stub drops:
by August Holding Low windows are about 24 min earlier, Marshalling Ring 12 min, Escort Track 2 min; the Moon and Sun
add under 0.3 min. Balance barely moves (seeds 1-3, approve everyone: 47.7 lifts and 141 seats a run against 47.0 and
136 on the stub). Checks: `tests/verify/nbody.test.js`, described in `tests/verify/README.md`. The window needs a delta-v; whatever the craft has spare buys review seats, one per
110 m/s, at most 6 (`seatsFor`). Lifts must dock before the ship's last safe day, so as ships leave in July and August
there are fewer and poorer windows. A Lark joins on 1 July because it can reach ships a Bulwark cannot.

Story choice Jerry accepted with the turn: the fleet stays in low orbit; the Interloper caused the Great Freeze and so
the deadline; by 2097 it is far away and moves no ship. Debris, storms and the Apex War are what wreck plans.

## Choices that come back

Some decisions schedule a follow-up 4 to 95 game days later (`DESK_FOLLOWUPS` in `desk.js`; delays come from the
desk's seeded random source, so a seed replays the same run). A follow-up is one of three things:

- a case that returns: the same person, with a new dossier that names the earlier one (a sibling left behind by a
  split orphan pair; a daughter whose father was approved instead of her; Freeze-refugee parents whose children
  were approved without them). It takes the place of the next new case, so a run keeps its length;
- a card that stops the clock (an ORC audit of a favour, a bribe or your own sister; Navy provosts with a warrant
  for the deserter, in the line or already in the fleet);
- a log line with effects (a denied guard sells the rota and a lift is scrubbed; a "ballot is a lie" protest;
  other clerks start moving names; a reporter sells her pages; a convict nobody checked hurts a man aboard; a
  letter from the fleet; a child born aboard; a dying man's last day; and others).

What they did is listed in the end report under "What came back". The practice run schedules none. Follow-ups are
plain JSON on the desk (`d.followups`, `d.record`), so they survive save and load; older saves load with none.

## The optional flying moment

The game is about choosing people; flying is a rare extra, approved by Jerry as "flying as a rare optional moment, no
new piloting features beyond that". Two to four times a run, when a lift reaches its ship, the clock stops on a card:
"Let guidance dock it" (first, and the same outcome as before) or "Fly the approach yourself". The card says the
stakes plainly.

When it is offered (`flConsider` and `FL_DESK` in `desk.js`, decided at launch from a hash of the seed and the lift,
so it never draws on the desk's own random source and the rest of the run is unchanged):

- a lift flying without escort (half of them);
- the first lift of a craft after a debris scrub: its guidance took a hit (seven in ten);
- if none has been offered by 15 April, the next lift (a guidance fault);
- the first lift to reach its ship in the last ten days (always; one place is kept for it, at most four a run).

The practice run never offers it.

Stakes: dock well and the fuel saved is one more review seat on that craft's next lift. Miss (too fast, off the axis,
out of fuel, drifting away or out of time) and the lift docks on a second pass 8 hours later, so the craft turns
round later. Only in the risky cases (no escort, damaged guidance) a miss also has a 1 in 5 chance of losing the lift
with everyone aboard. "Hand it to guidance" is always on screen and gives the guidance outcome. The result goes back
through `resolveApproach(desk, depId, result)`, a pure function; the desk stays plain JSON, and a reload in the middle
of a flight offers the card again.

The flight (`desk/core/flight.js`): the last 300 m, in the ship's local frame, radial up and along-track across, with
the lift coming in from behind along the V-bar. The relative motion is real: the Clohessy-Wiltshire (Hill) equations
for a circular orbit at the ship's altitude, mean motion from that orbit, coasts by the closed-form solution and
burns as impulses. Closing along-track drags the lift upward (the Coriolis term), so a pilot who only pushes towards
the ship drifts off the axis; the dotted line on screen is where the lift will coast. Touch: hold Radial out, Radial
in, Retro or Pro. Keys: arrows or WASD, G for guidance. A careful approach takes about 40 to 45 seconds.

Demo defaults, not figures for any real craft (`FL_RULES`): time runs 8x; 0.08 m/s² of thrust per axis; 6 m/s of
fuel; start 270 to 330 m behind and 25 to 45 m above or below, closing at 0.5 m/s; dock under 0.25 m/s, within 1 m of
the axis and under 0.15 m/s sideways; 90 s on the page. The stakes (`FL_DESK`) are tuning numbers too.

## Practice run

The title menu offers a practice run first until one has been finished or skipped on that browser. It walks a new
player through approving, a record check that finds a forgery, a household, exposure, where seats come from, a lift
leaving and a Navy card, then offers a real run. Practice cases do not expire, nothing arrives by itself, and nothing
is saved.

## Endings, past runs and sound

The end report opens with an epilogue (`deskEpilogue` in `desk/core/epilogue.js`, pure). It reads the run and takes
the first tone that fits: the overrun (the gate fell), the empty chair (half or more of the cases were never
answered), the compromised (two or more marks on file), the hard sky
(many of your people lost on lifts or dead aboard), the merciful one (far more approved than seats came for), the cold
arithmetician (most people turned away), or the steady hand. Then it says what mattered most for that tone: seats
filled or flown empty, people left in line, needs met or missed by name, households split, marks and favours, records
checked or never checked, choices that came back, approaches flown. Thresholds are in `EP_RULES`, demo defaults.

Each finished run (never practice) is added to a short history on this browser (`localStorage`
`noah-protocol:desk:history:v1`, newest first, at most 20): date, seed, tone, saved of seats, needs met. The title menu
shows it as Past runs, with Replay to start that seed again from 2 January.

Sound is synthesised (Web Audio, no files) and quiet; it starts on the first tap, as phones require. The header's
Sound button mutes it, remembered on this browser (`noah-protocol:desk:sound`). Muted, the audio context is
suspended. Cues: a low room tone during a run; a different stamp for approve, deny and file; two tones when a card
stops the clock; a rumble when a lift leaves with your people; a low minor chord when a lift is lost; one quiet note
for other alerts in the log; a short sting at the end, darker for the overrun, compromised and hard-sky endings.
Without Web Audio every call does nothing.

## Controls

Tap a choice to decide. Check the record costs six hours of the clock. Space holds the clock, 1 and 2 set the rate,
Left/Right or mouse back/forward step through the cases. Phone: Desk, Lifts and Log tabs at the bottom.

## What is fiction

Every person, case, consequence, number and event is a demo default, not Ex Uno canon; Jon Hill may replace any of it.
Names are built from the screen kit's lists of common names. Tuning numbers are in `DESK_RULES` and `DESK_NEEDS`;
follow-up delays, chances and effects are in `deskScheduleFollowups` and `DESK_FOLLOWUPS`.

## Startup: What's New and the title menu

As in Starwright, the game opens on What's New when something is new to this browser (a first visit included), then
on the title menu: Play (Continue, Practice run, New run), Past runs, Learn (How to play, The world of Ex Uno),
Options (Sound) and About (About, What's New). The header's Menu button holds the clock, saves and returns to it.
Opened from the practice run, the menu offers "Back to the practice run". A run in progress is never replaced on one
tap: New run, Replay and leaving the practice run for a real one ask first ("Keep my run" or "Start a new run").
Entries live in `desk/core/whatsnew.js`: add one at the top for every change a player will notice.
`?whatsnew=0` keeps the list away (the browser checks use it), `?whatsnew=1` always shows it.

## How the page draws

The page redraws a panel only when what it shows changes. While the clock runs, the open case, its buttons and the
case tabs stay the same elements and only the time left is rewritten, so nothing flashes and a tap that is under way
lands on the button it started on (`renderDesk`, `renderLine` and `renderLog` in `desk-app.js` each keep a key of
what they last drew). A new run always opens on the Desk tab. Under 700 px the header's tally stacks as three short
lines and the top strip is shortened to "Unofficial fan-made preview". A phone held sideways (under 520 px tall) gets
one scrolling sheet with the tab bar kept in reach instead of fixed panels.

## The demo tour

The title menu's Demo tour (`desk/ui/demo.js`, also `?demo=1`) plays about a minute of the real desk by itself, in
the manner of Starwright's demo tour: real state, not slides. It approves one case, checks the record of another and
decides it, lets the clock run to a lift, then plays the rest of the run in about twenty seconds with a stand-in
officer (`demoPick`: approve while fewer than eight wait in line, never for gold or favours) and ends on the real end
report, marked as the demo's. Captions run in the strip the practice run uses. It runs on a throw-away desk in memory:
the saved run, past runs and practice flag are never read or written, and stopping it drops the desk. `&fast=1` runs
it eight times quicker for the browser check.
