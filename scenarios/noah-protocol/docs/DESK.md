# The Noah Protocol: the dossier desk (private demo)

PRIVATE. Same rules as README.md: nothing public, nothing pushed or hosted. Not an official Ex Uno release.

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
| `desk/ui/tutorial.js` | The practice run: about five minutes, fixed cases, one coach instruction at a time |
| `tools/bundle.mjs --page desk` (`npm run build:desk`) | One file: `.build/noah-protocol-desk/index.html`, opens from disk or on a phone |
| `core/rendezvous_nbody.js`, `core/nbody_table.js` | The n-body window provider and its propagated table (made by `tools/make_nbody_table.mjs`) |
| `tests/unit/desk_core.test.js` | Rules: seats from delta-v, finality, line order, expiry, checks, cards, overrun, a whole run, save/load |
| `tests/unit/desk_followups.test.js` | Follow-ups: scheduled by the right choices, fire on their dates, survive save/load; the new case types; balance |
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

## Practice run

The briefing offers a practice run first until one has been finished or skipped on that browser. It walks a new
player through approving, a record check that finds a forgery, a household, exposure, where seats come from, a lift
leaving and a Navy card, then offers a real run. Practice cases do not expire, nothing arrives by itself, and nothing
is saved.

## Controls

Tap a choice to decide. Check the record costs six hours of the clock. Space holds the clock, 1 and 2 set the rate,
Left/Right or mouse back/forward step through the cases. Phone: Desk, Lifts and Log tabs at the bottom.

## What is fiction

Every person, case, consequence, number and event is a demo default, not Ex Uno canon; Jon Hill may replace any of it.
Names are built from the screen kit's lists of common names. Tuning numbers are in `DESK_RULES` and `DESK_NEEDS`;
follow-up delays, chances and effects are in `deskScheduleFollowups` and `DESK_FOLLOWUPS`.
