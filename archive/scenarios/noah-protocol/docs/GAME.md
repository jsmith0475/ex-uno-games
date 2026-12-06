# The Noah Protocol: the evacuation game (unofficial fan game)

Unofficial and fan-made (see the repository README). This is the older schedule console; the game now opens on Lift Operations (LIFTS.md).

You are a lift-operations officer of the UN Joint Space Command from 1 January 2097 (demo default start) to the
Second Great Cataclysm on 10 August 2097. Plan lifts from nine lift sites to five Human Remnant fleet ships, turn the
drop-ships round, re-plan when the Interloper moves a ship, and choose who goes.

| Path | What |
| --- | --- |
| `scenarios/noah-protocol/core/` | The game, pure JS, no DOM: time, rendezvous contract + stub, vessels, lists, events, game state machine |
| `scenarios/noah-protocol/ui/`, `scenarios/noah-protocol/css/`, `scenarios/noah-protocol/index.html` | The Lift Operations console (Ex Uno archive theme over the screen kit) |
| `scenarios/noah-protocol/tools/bundle.mjs` | One-file build: `.build/noah-protocol-game/index.html`, opens from disk or on a phone |
| `scenarios/noah-protocol/tests/unit/game_core.test.js` | The loop, scheduler, lists, vessels, save/load, a whole game |
| `scenarios/noah-protocol/tests/verify/` | Independent check of the window physics (see its README) |
| `scenarios/noah-protocol/tests/e2e/game.mjs` | Browser check, desktop and phone (`PW=<node_modules with playwright> node scenarios/noah-protocol/tests/e2e/game.mjs`) |

## The contract the n-body engine plugs into
See the header of `scenarios/noah-protocol/core/rendezvous.js`: a provider gives `windows()`, `landing()` and `state()`. The game only
talks to that object, so an n-body provider replaces the stub without game changes.

## Controls
Keys: 1 Hold, 2 one hour per second, 3 six hours per second, 4 one day per second, Space resumes, P plan, N next
window, Enter commit, O standing orders, X cancel the picked lift, M map, ? key index, Escape closes the key index.
Mouse back/forward buttons step drop-ships (over the globe they step sites). Phone: tabs at the bottom.

## What is fiction (labelled on screen)
Craft classes, fleet ships, capacities, lists, sites, events and the Interloper's moves are demo defaults, not Ex
Uno canon. Single-stage craft with ~9.7-9.9 km/s assume GEM technology (fiction). The windows are real geometry for a
rotating Earth with J2, but no Interloper, Moon or Sun pull yet.
