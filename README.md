<h1 align="center">The Noah Protocol</h1>

<p align="center"><b>Two hundred and nineteen days. Not enough seats. You decide who goes.</b></p>

<h3 align="center">A fan-made game set in the <a href="https://www.ex-uno.com">Ex Uno</a> universe.</h3>

<h2 align="center"><a href="https://jsmith0475.github.io/ex-uno-games/">▶ Play The Noah Protocol now</a></h2>

<p align="center">In your browser, on a computer or a phone. Nothing to install. Start with the five-minute practice run.</p>

<p align="center">
  <img src="media/desk-case.jpg" width="100%" alt="The review desk: a citizen dossier for a nurse on List A, with Approve and Deny, the next lift to the fleet ship HRT Meridian, and the countdown to 10 August 2097">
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

The Noah Protocol was the programme that decided who would be saved. This game puts you inside it.

It is January 2097, at Lift Site 01 on the coast at Kourou. The fleet waits in low orbit. Lifts climb to it in real
launch windows, worked out from real orbital mechanics, and every window has room for only a few people. You are the
review officer. The lists handle most names. The rest come to your desk as cases: a nurse with a cough the gate medic
waved through, an engineer whose papers look a little too perfect, a shipowner who leaves four kilos of gold on
your desk and asks for three seats.

- **Approve or deny.** Every decision is final. A case left unanswered for five days is turned away.
- **Check the record** when something feels wrong, but it costs six hours of a clock that never gives time back.
- **Watch the exposure.** If the town learns too much, the site is overrun and the run is over.
- **Live with it.** People you turned away, and people you let through, come back later in the run.

A full run lasts 30 to 45 minutes, from 2 January to the last lift before 10 August. Sometimes you are offered the
controls of a lift for its final approach to the fleet.

<p align="center">
  <img src="media/desk-briefing.jpg" width="62%" alt="The opening briefing at the Kourou review desk">
  <img src="media/desk-phone.jpg" width="30%" alt="The review desk on a phone">
</p>

## How it was built

Directed by Jerry Smith and written with Claude AI agents. It reuses the physics of
[Starwright](https://github.com/jsmith0475/Starwright), his browser spaceflight game, with n-body gravity added and
checked against independent references, so the launch windows behind every seat are computed, not made up.

Everything that comes from Ex Uno is marked in the code with the ex-uno.com page it came from. Everything invented for
the game is marked as a demo default, for the Ex Uno team to keep, change or replace. No Ex Uno images or logos are
copied here; the insignia are empty slots waiting for official art. See `world/WORLD.md` and
`scenarios/noah-protocol/docs/DESK.md`.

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
| `scenarios/noah-protocol/` | The first game. The dossier desk (`desk/`, `docs/DESK.md`) is the game; the older Lift Operations console and its docs (`docs/GAME.md`) sit beside it. |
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
npm run build:desk           # .build/noah-protocol-desk/index.html, the game as one file that opens from disk or on a phone
node tools/build-site.mjs    # .build/site/, what GitHub Pages serves (rebuilt from main by .github/workflows/pages.yml)
npm run build:noah-protocol  # .build/noah-protocol-game/index.html, the older Lift Operations console
npm run build:preview        # .build/exuno-preview/index.html
```

Browser checks need Playwright: `PW=<node_modules holding playwright> node scenarios/noah-protocol/tests/e2e/game.mjs`
and `node tests/e2e/exuno.mjs <preview.html>`. The engine runs as a page: `cd engine && python3 serve.py 8650`.

## Working here

Every change goes through a pull request on its own branch, with its tests passing. Build output (`.build/`),
`node_modules`, `scratch/` and Starwright's marketing media are kept out by `.gitignore`.
