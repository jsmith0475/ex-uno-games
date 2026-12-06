# Ex Uno games (private)

PRIVATE. A demo built by Jerry Smith to show Ex Uno's founder, Jon Hill. Ex Uno, its names, story and look belong to
Jon Hill, all rights reserved; he has not yet agreed to these games. Until he does: keep this repository private, copy
none of Ex Uno's image files or logos, and put nothing from here into the public Starwright repository.

Web link (Jerry's decision, 6 Dec 2026, to show the Ex Uno team): the dossier desk alone is served by GitHub Pages,
rebuilt from main by `.github/workflows/pages.yml` through `tools/build-site.mjs`. Only the built page goes up, unlisted
(noindex tag, robots.txt), but anyone who has the address can open it. Nothing else here is hosted.

A series of browser games set in the Ex Uno universe. Each scenario is a folder under `scenarios/` that reuses the
shared engine, screen kit and world.

## Layout

| Path | What |
| --- | --- |
| `engine/` | Shared physics and flight: a copy of Starwright (Jerry Smith's own, MIT) with n-body gravity and n-body flight added. Developed here from now on; nothing goes back to Starwright. Provenance in `engine/PROVENANCE.md`. |
| `kit/` | The themable screen kit, first copied from Starwright c553e46 (`kit/VENDORED.json` records the original hashes and the local changes since). |
| `kit/exuno/` | The Ex Uno look: archive theme (`theme/archive.js`), fonts (Oxanium, Fira Sans, SIL OFL), CSS paint (no images), and the preview page with two Ex Uno screens. |
| `world/` | Shared timeline, organisations, glossary, lift sites and orbits, archive records. Each entry is marked canon (with its ex-uno.com page), unconfirmed, or demo default. See `world/WORLD.md`. |
| `scenarios/noah-protocol/` | The first game: run the evacuation of Earth before August 2097. Game core, Lift Operations console, its own tests and docs (`docs/GAME.md`). |
| `tests/` | Tests of the shared Ex Uno layer (theme, page, world data) and its browser check. |
| `tools/bundle.mjs` | One-file build of the Ex Uno look preview. |
| `docs/` | `ASSETS_WANTED.md`: official art that would replace text slots, once Jon Hill agrees. |

A new scenario goes in `scenarios/<name>/` with its own `core/`, `ui/`, `tests/` and `tools/`, importing
`../../engine`, `../../kit` and `../../world` by relative path.

## Run

Node 22, no installs needed for the unit tests.

```sh
npm test                     # Ex Uno layer + every scenario's unit and verify tests
npm run test:engine          # engine unit tests (about 2 minutes)
npm run verify:engine        # engine physics verification against independent references (10 to 15 minutes)
npm run build:noah-protocol  # .build/noah-protocol-game/index.html, one file that opens from disk or on a phone
npm run build:preview        # .build/exuno-preview/index.html
```

Browser checks need Playwright: `PW=<node_modules holding playwright> node scenarios/noah-protocol/tests/e2e/game.mjs`
and `node tests/e2e/exuno.mjs <preview.html>`. The engine runs as a page: `cd engine && python3 serve.py 8650`.

## Working here

Every change goes through a pull request on its own branch, with its tests passing. Build output (`.build/`),
`node_modules`, `scratch/` and Starwright's marketing media are kept out by `.gitignore`.
