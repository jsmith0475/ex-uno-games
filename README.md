<h1 align="center">Ex Uno: The Noah Protocol</h1>

<p align="center"><b>2089. A dark world is falling toward the Moon. You have eight years, one ship, and seats for far too few.</b></p>

<p align="center">
An unofficial, fan-made 3D spaceflight and interactive story game set in the <i>Ex Uno</i> universe.<br>
Real orbital mechanics. All 25 missions across 2089&ndash;2097. Runs directly in your browser.
</p>

<h2 align="center"><a href="https://jsmith0475.github.io/ex-uno-games/">▶ Play The Noah Protocol now</a></h2>

<p align="center"><sub>A computer with a keyboard and mouse &middot; Unlisted GitHub Pages build &middot; Saves progress in your browser</sub></p>

<p align="center">
  <a href="#whats-new"><b>What's New</b></a> &middot;
  <a href="#the-story"><b>The Story</b></a> &middot;
  <a href="#the-fleet"><b>The Fleet</b></a> &middot;
  <a href="#three-acts-twenty-five-missions"><b>25 Missions</b></a> &middot;
  <a href="#what-is-real-and-what-is-invented"><b>Real Physics</b></a> &middot;
  <a href="#controls"><b>Controls</b></a> &middot;
  <a href="#for-developers"><b>Developers</b></a>
</p>

<p align="center">
  <img src="media/shot-flight.png" width="100%" alt="HRV Windward and escort craft in orbit above a volumetric cloud-wrapped Earth in Ex Uno: The Noah Protocol">
</p>

<p align="center">
  <sub><i>Ex Uno: The Noah Protocol</i> &mdash; live 3D orbit above Earth with raymarched volumetric clouds, dynamic drive lighting, and real-time HUD.</sub>
</p>

---

## What's New

Every launch opens on **What's New** whenever a new update ships (and you can revisit it anytime from **WHAT'S NEW** on the title menu):

- **Guided Missiles, Flares &amp; Afterburner Boost** &mdash; Lock on and fire guided missiles (`G`), pop decoy flares (`C`) to break incoming Apex raider missile locks, and hit `Shift` for an afterburner surge with FOV kick and drive bloom.
- **Point-Defense Turrets, Ship Collisions &amp; Wingman Orders** &mdash; *HRV Windward* and allied cruisers fire automated PDC tracers at incoming missiles and rubble, hostile ships collide with sparks and damage, and escorts obey **Cover / Attack / Hold** (`4` / `5` / `6`).
- **Skirmish Mode &amp; Loadouts** &mdash; Jump straight into repeatable fleet engagements from **SKIRMISH** on the title menu, choose **Swift Interceptor** or **RSN Windward**, toggle **Standard / Veteran** difficulty, and track best clear records.
- **Volumetric Clouds &amp; Atmospheric Lighting** &mdash; Earth now wears a raymarched volumetric cloud shell (`RE + 6 km` to `RE + 26 km`) with Beer-Lambert absorption, Henyey-Greenstein sun-lit silver linings, and reddened terminator light.
- **Dynamic Drive &amp; Impact Lighting** &mdash; Focused ships cast a dynamic thruster glow onto nearby hulls, while impacts and explosions flash with pooled point lights.
- **Post-Processing &amp; Adaptive 60 fps** &mdash; Subtle edge chromatic dispersion sharpens the final pass, and an adaptive pixel-ratio governor holds a smooth 60 fps.
- **Act-Intro Cinematics** &mdash; Each act opens with its own intro film (or a title card when video is off), replayable anytime from **CINEMATICS** on the title menu.
- **Full 25-Mission Campaign &amp; Live Fleet Codex** &mdash; All three acts from 2089 to 10 August 2097 are playable end to end, with an interactive 3D ship viewer in **THE FLEET**.

<table>
  <tr>
    <td width="33%" align="center">
      <img src="media/shot-whatsnew.png" width="100%" alt="What's New startup screen over 3D Earth"><br>
      <sub><b>What's New on Launch</b></sub>
    </td>
    <td width="33%" align="center">
      <img src="media/shot-title.png" width="100%" alt="Main title menu over the Windward and Earth"><br>
      <sub><b>Title Menu &amp; Live Scene</b></sub>
    </td>
    <td width="33%" align="center">
      <img src="media/shot-map.png" width="100%" alt="3D Orbital Map view showing trajectories and bodies"><br>
      <sub><b>Orbital Map (M)</b></sub>
    </td>
  </tr>
</table>

---

## The Story

It is **2089**. A dark world &mdash; **the Interloper** &mdash; is falling toward the Moon, the **Great Freeze** is coming behind it, and the Human Remnant has until **10 August 2097** to lift whoever it can off the Earth.

You are the new captain of one ship in that fleet, the carrier **HRV Windward**. You fly the ship, you fly the interceptors and tugs in its hangar, and you decide who comes aboard.

- **Interactive story first:** Between missions you stand on the command deck with your crew &mdash; tracking the date, the days left, the people you have brought aboard, and the people you have lost.
- **Decisions that stick:** Inside missions, the clock stops when a decision is yours. Who you rescue, what you promise, and who you turn away changes who speaks to you, who flies beside you, and how the ending reads back your record.
- **Fly by hand or hand the helm to the crew:** Press **H** at any time to let your crew fly a step while you watch, or pick **Watch it flown** from Orders. The decisions are always yours.

> **Canon &amp; Disclaimer:** This is not an official *Ex Uno* release and is not endorsed by its creators. *Ex Uno*, its names, and its story belong to **Jon Hill**. Every ship, person, place, and number invented for this game is a placeholder, not *Ex Uno* canon; they are listed in [game/docs/PLACEHOLDERS.md](game/docs/PLACEHOLDERS.md).

---

## The Fleet

All ships and stations are procedural 3D designs built in code (with optional binary `.glb` asset support via `game/js/render/glb.js`), inspectable in-game through **THE FLEET** codex (`game/models.html`):

| Craft | Class | Role in the Fleet |
| --- | --- | --- |
| **HRV Windward** | Carrier | Your command ship, hangar, guns, and mobile home for the evacuation |
| **Swift** | Interceptor | Fast, agile escort launched from the Windward's hangar for defense and intercept |
| **Mule** | Orbital Tug | Heavy RCS &amp; grappling craft for towing pods, keels, ice, and failing lifters |
| **Lifter** | Gravity-Drive Transport | Carries hundreds of evacuees up from the freezing surface to orbit |
| **Raider** | Desperate / Hostile Craft | Ships belonging to those left without seats on the arks |
| **Ark One** | Colony Ark | Assembled at the Lagrange yard behind the Moon for the 2097 departure |

---

## Three Acts, Twenty-Five Missions

The full campaign spans eight years across three acts and the day of departure. Missions take two to twelve minutes each, and your progress saves automatically in the browser.

### Act I &mdash; 2089&ndash;2090
| # | Mission | What you do |
| --- | --- | --- |
| 1 | **First Command, April 2089** | Take the Windward out, fire the guns, land an interceptor in your own hangar |
| 2 | **Something in the Dark** | Read three survey buoys for an astronomer, then decide who is told |
| 3 | **The Pass** | Break up rubble thrown at the ship as the dark world goes by |
| 4 | **Rescue at Kestrel Ring** | Dock a tug to a tumbling wreck, twice, and choose who is first |
| 5 | **The Debris Field** | Tow six escape pods home before their air runs out |
| 6 | **The Order** | Carry the council to the fleet and hear the Noah Protocol read |

### Act II &mdash; 2091&ndash;2095
| # | Mission | What you do |
| --- | --- | --- |
| 7 | **Stake the Yard, 2091** | Set four anchor beacons at the empty point behind the Moon |
| 8 | **Ice from the Moon** | Catch ice containers thrown up from the Moon's south pole |
| 9 | **The Slingshot** | Burn round the Moon to throw the ice home, or stop for twelve stranded miners |
| 10 | **Keel** | Tow the first ark's keel into the yard and set the pace of the work |
| 11 | **The First Raid** | Hold off the people who have no seat, then decide what to do with one of their ships |
| 12 | **Dark Cities** | See the last lift out of a frozen harbour; keep a failing lifter alive with a tug |
| 13 | **Guard the Yard** | Their captain asks for water instead of shooting. Answer him |
| 14 | **The First Ark** | Stay beside Ark One on her first burn |

### Act III &mdash; 2095&ndash;10 August 2097
| # | Mission | What you do |
| --- | --- | --- |
| 15 | **First Lift, March 2095** | Guard three lifters and 2,400 people against raiders |
| 16 | **The Long Way Up** | Fly a lifter with 800 people aboard to the docking arm by hand, and decide what to do about forty more |
| 17 | **Into the Ark** | Take the first passengers across to Ark One, and decide how they are berthed |
| 18 | **A Flag Nobody Flies** | An old navy cruiser offers her guns for seats. Then the raiders arrive |
| 19 | **Requisition** | A harbour town built its own ship. The council wants its drive |
| 20 | **The Big Convoy** | Three thousand people in one climb, and two groups of raiders |
| 21 | **The Offer** | Meet the raiders' captain alone, guns cold, at the wreck of Kestrel Ring |
| 22 | **Storm Season** | Stand between a band of wreckage and a terminal with no shutters |
| 23 | **Two Pads** | One more launch before the ice shelf breaks, and two pads ready to go |
| 24 | **The Last Lift, 9 August 2097** | Everyone who wants a lifter comes for these three |
| 25 | **The Tenth of August** | Keep your promises, answer one last question, and leave with the fleet |

---

## What Is Real and What Is Invented

- **Real Ephemeris &amp; Gravity:** The Earth, Moon, and Sun sit where they will really be on each mission date (positions from **NASA JPL Horizons**, 2089 to 2097), at true scale. Ships move by **velocity Verlet** integration at 60 Hz under real gravity; every orbit in the game is a real orbit.
- **Coastlines &amp; Freeze Progression:** Earth coastlines come from **Natural Earth** (public domain), and the ice line creeps equatorward year by year across the campaign as city lights dim.
- **Fiction &amp; Placeholders:** Drives are far stronger than anything flown today so missions fit in minutes. Lifters ride a gravity drive along a scripted climb, and the Interloper's gravitational pull is told in the story rather than simulated.
- **Zero External Runtime Dependencies:** `game/` bundles `three.js` (MIT) and all shaders/geometry locally so the deployed site makes zero third-party network requests.
- **Known Limits:** Ships do not collide with each other yet, Earth's gravity field is spherical, and sound synthesis has not been tuned on every desktop audio setup.

---

## Controls

| Key | Action |
| --- | --- |
| **W / S** | Throttle main drive up / down |
| **A / D** &amp; **Q / E** | Turn &amp; strafe |
| **Space** | Fire guns |
| **G** | Fire guided missile (hold nose on target to lock) |
| **C** | Deploy decoy flares |
| **Shift** | Afterburner / emergency boost |
| **4 / 5 / 6** | Escort orders: Cover / Attack / Hold fire |
| **H** | Hand the helm to the crew (or take it back) |
| **M** | Toggle the 3D Orbital Map |
| **P** | Show all keys &amp; controls |
| **N** | Mute / unmute synthesized audio |

URL query switches for testing &amp; demos: `?demo=1` (live AI-flown demo), `?whatsnew=0` / `?whatsnew=1`, `?q=low`, `?introvid=0`, `?auto=1`, `?start=flight&m=<mission-id>`.

---

## For Developers

No build step and nothing to install to play: serve `game/` from any local static web server.

```bash
npm test                 # unit tests: orbital maths, all 25 missions headless, What's New, site checks
npm run test:browser     # plays the story in a real browser (needs Playwright)
npm run build            # builds _site/ for GitHub Pages (excludes archive/ and tests/)
npm run serve            # serves the game locally at http://localhost:8765
```

| Folder | What it holds |
| --- | --- |
| `game/js/physics` | Orbital maths, Earth and Moon constants, NASA JPL Horizons Solar System data |
| `game/js/sim` | Ships, weapons, the crew's helm, the 60 Hz mission engine (runs headlessly) |
| `game/js/story` | The cast, all 25 missions across 3 acts, act-intro metadata, and campaign state |
| `game/js/render` | Volumetric clouds, dynamic lighting, ships, station, Earth, and post-processing (`three.js`) |
| `game/js/ui` | HUD, orbital map, What's New release notes, reading pages, and Web Audio synth |
| `game/lib/three` | `three.js` (MIT licence), vendored locally for offline/self-contained builds |
| `archive/` | Three earlier prototypes (scheduler, review desk, lift flying); kept for history, excluded from site builds |

The live site is rebuilt automatically from `main` by [.github/workflows/pages.yml](.github/workflows/pages.yml).
