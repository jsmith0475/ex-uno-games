# The Noah Protocol

**An unofficial, fan-made space game set in the Ex Uno universe. Work in progress.**

**Play it:** https://jsmith0475.github.io/ex-uno-games/ (a computer with a keyboard and mouse; the page is unlisted)

It is 2089. A dark world is falling toward the Moon, the Great Freeze is coming behind it, and the Human Remnant has
until 10 August 2097 to lift whoever it can off the Earth. You are the new captain of one ship in that fleet, the
carrier HRV Windward. You fly the ship, you fly the craft in its hangar, and you decide who comes aboard.

It is an interactive story first. Between missions you are on the command deck with your crew: the date, the days
left, the people you have brought aboard and the people you have lost. Inside missions the clock stops when a
decision is yours, and what you choose is remembered.

This is not an official Ex Uno release and is not endorsed by its creators. Ex Uno, its names and its story belong to
Jon Hill. Every ship, person, place and number invented for this game is a placeholder, not Ex Uno canon; they are
listed in [game/docs/PLACEHOLDERS.md](game/docs/PLACEHOLDERS.md).

## What is playable now

The whole story: three acts and the day of departure, twenty-five missions, with an ending that reads back what you
did. Your progress is saved in the browser.

| | Mission | What you do |
| --- | --- | --- |
| 1 | First Command, April 2089 | Take the Windward out, fire the guns, land an interceptor in your own hangar |
| 2 | Something in the Dark | Read three survey buoys for an astronomer, then decide who is told |
| 3 | The Pass | Break up rubble thrown at the ship as the dark world goes by |
| 4 | Rescue at Kestrel Ring | Dock a tug to a tumbling wreck, twice, and choose who is first |
| 5 | The Debris Field | Tow six escape pods home before their air runs out |
| 6 | The Order | Carry the council to the fleet and hear the Noah Protocol read |
| 7 | Stake the Yard, 2091 | Set four anchor beacons at the empty point behind the Moon |
| 8 | Ice from the Moon | Catch ice containers thrown up from the Moon's south pole |
| 9 | The Slingshot | Burn round the Moon to throw the ice home, or stop for twelve stranded miners |
| 10 | Keel | Tow the first ark's keel into the yard and set the pace of the work |
| 11 | The First Raid | Hold off the people who have no seat, then decide what to do with one of their ships |
| 12 | Dark Cities | See the last lift out of a frozen harbour; keep a failing lifter alive with a tug |
| 13 | Guard the Yard | Their captain asks for water instead of shooting. Answer him |
| 14 | The First Ark | Stay beside Ark One on her first burn |
| 15 | First Lift, March 2095 | Guard three lifters and 2,400 people against raiders |
| 16 | The Long Way Up | Fly a lifter with 800 people aboard to the docking arm by hand, and decide what to do about forty more |
| 17 | Into the Ark | Take the first passengers across to Ark One, and decide how they are berthed |
| 18 | A Flag Nobody Flies | An old navy cruiser offers her guns for seats. Then the raiders arrive |
| 19 | Requisition | A harbour town built its own ship. The council wants its drive |
| 20 | The Big Convoy | Three thousand people in one climb, and two groups of raiders |
| 21 | The Offer | Meet the raiders' captain alone, guns cold, at the wreck of Kestrel Ring |
| 22 | Storm Season | Stand between a band of wreckage and a terminal with no shutters |
| 23 | Two Pads | One more launch before the ice shelf breaks, and two pads ready to go |
| 24 | The Last Lift, 9 August 2097 | Everyone who wants a lifter comes for these three |
| 25 | The Tenth of August | Keep your promises, answer one last question, and leave with the fleet |

- Fly it yourself, or press **H** at any time and the crew flies that step while you watch. Orders also has
  **Watch it flown**. The decisions are always yours.
- **M** opens the orbital map. **How to fly** lists every key.
- Missions take two to twelve minutes each. What you decide early changes who speaks to you later, who flies beside
  you, who shoots at you, and how the story ends.

## What is real and what is invented

- The Earth, Moon and Sun are where they will really be on that date (positions from NASA JPL Horizons, 2089 to 2097),
  at true size. Ships move under real gravity; every orbit in the game is a real orbit.
- The drives are fiction: far stronger than anything flown today, which is what lets a mission fit in minutes.
- Lifters ride a gravity drive from the Ex Uno story. The game moves them along a set path instead of flying them
  with physics. The dark world in the sky is painted there; its pull is told in the story, not yet computed.
- Ships and the station are original designs, made in code. The game has no picture, model or sound files.

Known limits today: ships do not collide with each other, the Earth is a plain sphere for gravity, and nobody has yet
listened to the sound on a real computer.

## For developers

No build step and nothing to install to play: open `game/index.html` through any local web server.

```
npm test                 # unit tests: orbital maths, every mission flown without a screen, public-repository checks
npm run test:browser     # plays the story in a real browser (needs Playwright)
npm run build            # builds the folder that goes on the web link
npm run serve            # serves the game at http://localhost:8765
```

| Folder | What it holds |
| --- | --- |
| `game/js/physics` | Orbital maths, Earth and Moon, the Solar System data |
| `game/js/sim` | Ships, weapons, the crew's helm, the mission engine. Runs without a screen |
| `game/js/story` | The cast, the missions of each act, and the campaign that remembers what you did |
| `game/js/render` | Ships, station, Earth and space, drawn with three.js |
| `game/js/ui` | The instrument overlay and sound |
| `game/lib/three` | three.js (MIT licence), copied in so the page needs no outside files |
| `archive/` | The three earlier games (scheduler, review desk, lift flying). Kept for history, not on the web link |

Coastlines come from Natural Earth (public domain). The web link is rebuilt from `main` by GitHub Actions.
