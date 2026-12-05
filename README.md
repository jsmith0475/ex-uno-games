# The Noah Protocol: Ex Uno layer (private demo)

PRIVATE. A demo built by Jerry Smith to show Ex Uno's founder, Jon Hill. Ex Uno, its names, story and look belong to
Jon Hill, all rights reserved; he has not yet agreed to this game. Until he does: keep this folder local, push it to
no public repository, host nothing, copy none of Ex Uno's image files or logos. Nothing here goes into the public
Starwright repository (its content-fence test would fail it anyway).

## What is here

| Path | What |
| --- | --- |
| `kit/` | The themable screen kit, vendored unchanged from Starwright main at c553e46 (`kit/VENDORED.json` holds hashes; a test fails if it is edited here). |
| `exuno/theme/archive.js` | The Ex Uno archive theme: every colour, face, frame and word on the kit's screens. |
| `exuno/css/` | Fonts (Oxanium, Fira Sans, both SIL OFL, licences in `exuno/fonts/`), archive paint (starfield, scanlines, grain, HUD slashes, rings), page layout. CSS only, no images. |
| `exuno/world/` | Timeline, organisations, glossary, lift sites and orbits, archive records. Each entry is marked canon (with its ex-uno.com page), unconfirmed, or demo default. All prose is original. |
| `exuno/js/` | The preview page and two Ex Uno screens (recovered files, timeline) built from kit parts. |
| `tests/unit/` | 39 tests: theme complete and AA-readable, on Ex Uno's palette, paint-only CSS, fonts and licences present, timeline and records consistent with canon, insignia left as slots, no image files, kit unchanged, preview self-contained. |
| `docs/` | `WORLD.md` (canon vs default, questions for Jon Hill), `ASSETS_WANTED.md`, `WAITS_ON_ENGINE.md`. |

## Run

```sh
node --test 'tests/unit/*.test.js'          # (the bare folder form fails on Node 22)
node tools/bundle.mjs                       # one-file preview in .build/exuno-preview/index.html
```

Open the preview in Chrome. Keys: **T** switches between the Ex Uno archive theme and the kit's Plain theme;
**Shift+1..6** picks a screen. `?screen=console|roster|map|archive|timeline|lines`, `?still=1` holds the clock.
