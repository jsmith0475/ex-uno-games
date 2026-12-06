# The Noah Protocol

**An unofficial, fan-made space game set in the Ex Uno universe. Work in progress.**

**Play it:** https://jsmith0475.github.io/ex-uno-games/ (a computer with a keyboard and mouse; the page is unlisted)

It is 2095. The Great Freeze has reached the Carolinas, and the Human Remnant is lifting people off the ice to the
fleet that will leave on 10 August 2097. You are the captain of one ship in that fleet, the carrier HRV Windward.
You fly the ship itself, and you fly the craft in its hangar.

This is not an official Ex Uno release and is not endorsed by its creators. Ex Uno, its names and its story belong to
Jon Hill. Every ship, person, place and number invented for this game is a placeholder, not Ex Uno canon; they are
listed in [game/docs/PLACEHOLDERS.md](game/docs/PLACEHOLDERS.md).

## What is playable now

One mission, built to prove the look and the feel before the rest of the campaign is made.

**First Lift, 14 March 2095.** Bring the Windward along its orbit to the lift station Terminal Seven. Three lifters
are climbing from the ice with 2,400 people. Two raiders come for them. Launch in an interceptor, drive the raiders
off, see the lifters dock, and land back in your own hangar.

- Fly it yourself, or press **H** at any time and the crew flies while you watch. The title screen also has
  **Watch it flown**.
- **M** opens the orbital map. **How to fly** on the title screen lists every key.
- The mission takes about nine minutes.

## What is real and what is invented

- The Earth, Moon and Sun are where they will really be on that date (positions from NASA JPL Horizons, 2089 to 2097),
  at true size. Ships move under real gravity; the carrier's orbit at 420 km is a real orbit.
- The drives are fiction: far stronger than anything flown today, which is what lets a mission fit in minutes.
- Lifters ride a gravity drive from the Ex Uno story. The game moves them along a set path instead of flying them
  with physics.
- Ships and the station are original designs, made in code. The game has no picture, model or sound files.

Known limits today: ships do not collide, the Earth is a plain sphere for gravity, and there is one mission.

## For developers

No build step and nothing to install to play: open `game/index.html` through any local web server.

```
npm test                 # unit tests: orbital maths, the mission flown without a screen, public-repository checks
npm run test:browser     # plays the mission in a real browser (needs Playwright)
npm run build            # builds the folder that goes on the web link
npm run serve            # serves the game at http://localhost:8765
```

| Folder | What it holds |
| --- | --- |
| `game/js/physics` | Orbital maths, Earth and Moon, the Solar System data |
| `game/js/sim` | Ships, weapons, the crew's helm, the mission. Runs without a screen |
| `game/js/render` | Ships, station, Earth and space, drawn with three.js |
| `game/js/ui` | The instrument overlay and sound |
| `game/lib/three` | three.js (MIT licence), copied in so the page needs no outside files |
| `archive/` | The three earlier games (scheduler, review desk, lift flying). Kept for history, not on the web link |

Coastlines come from Natural Earth (public domain). The web link is rebuilt from `main` by GitHub Actions.
