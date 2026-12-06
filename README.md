<h1 align="center">The Noah Protocol</h1>

<p align="center"><b>Two hundred and twenty days. One lifter. You fly it.</b></p>

<h3 align="center">A fan-made game set in the <a href="https://www.ex-uno.com">Ex Uno</a> universe.</h3>

<h2 align="center"><a href="https://jsmith0475.github.io/ex-uno-games/">▶ Play The Noah Protocol now</a></h2>

<p align="center">In your browser, on a computer or a phone. Nothing to install. The first flight starts 120 metres from the ship.</p>

<p align="center">
  <img src="media/flight-pad.jpg" width="100%" alt="The lifter Lark L-11 on the pad at Kourou, with the mission card, the guidance button and the flight instruments">
</p>

<p align="center"><sub>Unofficial and fan-made, a work in progress. Not an official Ex Uno release and not endorsed by its creators.
The people, cases, places, craft and numbers in the game are placeholders invented for this demo, not Ex Uno canon.</sub></p>

---

## What Ex Uno is

[Ex Uno](https://www.ex-uno.com) calls itself "the 21st century's first true mythology": an open, fan-driven
storytelling universe whose community helps shape the story, with films, lore and a growing glossary instead of a
single studio's canon. Its history runs from the colonisation of the Solar System in the 2020s, through the space
navies and the wars of the first space age, to the Age of Cataclysms of 2089 to 2097: a rogue planet called the
Interloper, the birth of a new star, Utu, the Great Freeze, and finally the Second Great Cataclysm that ends Earth on
**10 August 2097**. Fewer than 700 million people leave in time. They become the Human Remnant.

Ex Uno, its names, story and look belong to Jon Hill, all rights reserved. Find the lore, the films and the community
(Discord, YouTube, Instagram, Facebook) at **[ex-uno.com](https://www.ex-uno.com)**.

## The game

The Noah Protocol was the programme that decided who would be saved, and then had to get them off the ground.
This game puts you in the pilot's seat.

It is January 2097, at Lift Site 01 on the coast at Kourou. The fleet waits in low orbit and leaves on 10 August.
You fly the site's light lifter. Every three weeks it can go once, with people from the list in the cabin.

- **Fly it for real.** A full 3D flight with real orbital mechanics: launch, gravity turn, orbit, the chase around
  the planet, and a docking at walking pace.
- **Learn it backwards.** The first flight is an empty proving flight that starts 120 metres from the ship. Then the
  chase from orbit. Then the whole lift from the pad.
- **Ask guidance.** One button flies the step you are on: the ascent, the chase or the docking. Take the controls
  back whenever you like.
- **Earn the cabin.** Every step you fly by hand raises the load the lifter is cleared to carry. A lost lifter costs
  the people aboard and six weeks.
- **On a phone too.** On-screen controls for throttle, staging, steering and thrusters.

The flights are at reduced scale: the Earth you fly around is about one tenth the true size, so a launch takes
minutes. A campaign is up to eleven lifts.

<p align="center">
  <img src="media/flight-dock.jpg" width="66%" alt="The final approach to the fleet ship HRT Meridian, with the docking aid showing where the ring is">
  <img src="media/flight-phone.jpg" width="24%" alt="The same approach on a phone, with on-screen steering and thruster pads">
</p>
<p align="center">
  <img src="media/lift-operations.jpg" width="80%" alt="Lift Operations: the date, days until the fleet leaves, people aboard, the lift on the pad and the flight log">
</p>

**The review desk**, the first game built here, is one tap away at
[desk/](https://jsmith0475.github.io/ex-uno-games/desk/): you are the review officer deciding who joins the line
for a seat. A full run lasts 30 to 45 minutes.

<p align="center">
  <img src="media/desk-briefing.jpg" width="62%" alt="The opening briefing at the Kourou review desk">
  <img src="media/desk-phone.jpg" width="30%" alt="The review desk on a phone">
</p>

## How it was built

Directed by Jerry Smith and written with Claude AI agents. It reuses the physics of
[Starwright](https://github.com/jsmith0475/Starwright), his browser spaceflight game, with n-body gravity added and
checked against independent references. The flight page is that engine, dressed in the Ex Uno look, with this
game's lifts, guidance buttons and touch controls on top.

Everything that comes from Ex Uno is marked in the code with the ex-uno.com page it came from. Everything invented for
the game is marked as a demo default, for the Ex Uno team to keep, change or replace. No Ex Uno images or logos are
copied here; the insignia are empty slots waiting for official art. See `world/WORLD.md`,
`scenarios/noah-protocol/docs/LIFTS.md` and `scenarios/noah-protocol/docs/DESK.md`.

Feedback from the Ex Uno community is welcome: open an issue.

## For developers

A series of browser games set in the Ex Uno universe. Each scenario is a folder under `scenarios/` that reuses the
shared engine, screen kit and world.

## Layout

| Path | What |
| --- | --- |
| `engine/` | Shared physics and flight: a copy of Starwright (Jerry Smith's own, MIT) with n-body gravity and n-body flight added. Developed here from now on; nothing goes back to Starwright. Provenance in `engine/PROVENANCE.md`. |
| `kit/` | The themable screen kit, first copied from Starwright c553e46 (`kit/VENDORED.json` records the original hashes and the local changes since). |
| `kit/exuno/` | The Ex Uno look: archive theme (`theme/archive.js`), fonts (Oxanium, Fira Sans, SIL OFL), CSS paint (no images), and the preview page with two Ex Uno screens. |
| `world/` | Shared timeline, organisations, glossary, lift sites and orbits, archive records. Each entry is marked canon (with its ex-uno.com page), unconfirmed, or demo default. See `world/WORLD.md`. |
| `scenarios/noah-protocol/` | The first game. Lift Operations (`lifts/`, `docs/LIFTS.md`) is the campaign page the game opens on, and it sends each lift to the flight page (`engine/js/np/`). The review desk (`desk/`, `docs/DESK.md`) and the older schedule console (`docs/GAME.md`) sit beside it. |
| `tests/` | Tests of the shared Ex Uno layer (theme, page, world data) and its browser check. |
| `tools/bundle.mjs` | One-file build of the Ex Uno look preview. |
| `docs/` | `ASSETS_WANTED.md`: official art that would replace text slots. |
| `media/` | README screenshots of the game. |

A new scenario goes in `scenarios/<name>/` with its own `core/`, `ui/`, `tests/` and `tools/`, importing
`../../engine`, `../../kit` and `../../world` by relative path.

## Run

Node 22, no installs needed for the unit tests.

```sh
npm test                     # Ex Uno layer + every scenario's unit and verify tests
npm run test:engine          # engine unit tests (about 2 minutes)
npm run verify:engine        # engine physics verification against independent references (10 to 15 minutes)
node tools/build-site.mjs    # .build/site/, what GitHub Pages serves: Lift Operations, flight/ and desk/ (rebuilt from main by .github/workflows/pages.yml)
npm run build:lifts          # .build/noah-protocol-lifts/index.html, the Lift Operations page alone
npm run build:desk           # .build/noah-protocol-desk/index.html, the review desk as one file that opens from disk or on a phone
npm run build:noah-protocol  # .build/noah-protocol-game/index.html, the older Lift Operations console
npm run build:preview        # .build/exuno-preview/index.html
```

Browser checks need Playwright: `PW=<node_modules holding playwright> node scenarios/noah-protocol/tests/e2e/lifts.mjs`
(the whole site: Lift Operations, a flight, the desk), `.../tests/e2e/desk.mjs`, `.../tests/e2e/game.mjs`
and `node tests/e2e/exuno.mjs <preview.html>`. The engine runs as a page: `cd engine && python3 serve.py 8650`.

## Working here

Every change goes through a pull request on its own branch, with its tests passing. Build output (`.build/`),
`node_modules`, `scratch/` and Starwright's marketing media are kept out by `.gitignore`.
