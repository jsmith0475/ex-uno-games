# The real Solar System layer

What `solar/` holds for the real Sun, planets and Moon of The Noah Protocol, where every number comes from, the
choices made, and the measured limits. The binding interface is `CONTRACT.md`; this file explains it. The
Interloper (`js/interloper.js`) is a separate piece and is not described here.

All measurements below were made on the cloud build machine (Node 22, December 2026). **Nothing here has been run
on the Mac or in a browser.** Wall times will differ on other machines; errors will not (the runs are deterministic).

## What is there

| File | What it does |
| --- | --- |
| `js/constants.js` | `EPOCH_JD_TDB` (2484052.5), `END_JD_TDB` (2487217.5), `DAY`, `AU`, `jdToT`, `tToJd`, `dateToT` (dates read as TDB), `tToDate` |
| `js/system.js` | `BODY_IDS`, `PARENT`, `GM` / `GM_KM3`, `realSystem({ frame })`, `REAL_DEFS`, `REAL_SYSTEM_DATA`, and helpers `horizonsState`, `osculatingElements`, `eclToGame`, `gameToEcl`, `PHYS`, `GAME_DEFAULTS` |
| `js/bake.js` | `bakeSolar(sys, { t1, h = 300, sampleDt = 3600 })`: the engine's `bakeEphemeris`, returning its `EphemerisTable`; `bakedBytes`, `GAME_T1` |
| `data/horizons_2089.js` | The Horizons fixture as a browser-loadable module, generated, every value verbatim |
| `tools/make_data.mjs` | Regenerates `data/horizons_2089.js` from `fixtures/hz_raw.json` and checks the copy token by token |
| `tools/bake_solar.mjs` | Bakes 2089-01-01 .. 2097-09-01 and reports time, size, drift; `--measure` repeats the measurements below |
| `tests/unit/solar_system.test.js` | 10 tests: time, data, ids/parents/GMs, frames, barycentre, REAL_DEFS through `buildSystem`, relief, the 8 Horizons epochs |
| `tests/unit/solar_bake.test.js` | 6 tests: table shape, starting sample, conserved quantities, read-back, equality with the engine's `NBodyEphemeris`, JSON |

Run the tests from the folder that holds `solar/` and `engine/`: `node --test 'solar/tests/unit/*.test.js'`.
The modules import the engine by relative path (`../../engine/js/...`), so `solar/` and `engine/` must stay siblings
when served. There is no `package.json` in `solar/`; Node 22 recognises the files as ES modules from their syntax
(no warning was printed here).

## Sources

- **States**: JPL Horizons (DE441), fetched 5 December 2026 (`fixtures/hz_raw.json`; see CONTRACT.md). Solar System
  Barycentre centre, ecliptic and mean equinox of J2000, TDB. Mars to Pluto are the Horizons **system barycentres**
  (ids 4 to 9), not the planets' centres.
- **GM**: DE440, https://ssd.jpl.nasa.gov/astro_par.html (the contract's table). Mars to Pluto use the **system
  (barycentre) GMs**, planet plus moons, to match the barycentre states. For Pluto that matters: the system GM is
  975.5 km^3/s^2, Pluto alone about 870 (NASA fact sheet), so the engine's surface gravity for Pluto (GM / R^2) is
  0.69 m/s^2, 12 % above Pluto's own 0.62. For Jupiter, Saturn and Neptune the moons add about 2e-4 of the GM.
- **Mean radius, sidereal rotation, atmospheres**: NASA GSFC Planetary Fact Sheets (D. R. Williams),
  https://nssdc.gsfc.nasa.gov/planetary/factsheet/ , the per-body pages, read 5 December 2026:

  | Body | Mean radius (km) | Sidereal rotation (h) | Air: density (kg/m^3), scale height (km) |
  | --- | --- | --- | --- |
  | Sun | 695,700 | 609.12 (the sheet's adopted period at 16 deg latitude) | |
  | Mercury | 2439.7 | 1407.6 | |
  | Venus | 6051.8 | -5832.6 | ~65 at the surface, 15.9 |
  | Earth | 6371.0 | 23.9345 | 1.217, 8.5 |
  | Moon | 1737.4 | 655.720 (synchronous: given to the engine as `'tidal'`) | |
  | Mars | 3389.5 | 24.6229 | ~0.016 +/- 0.006, 11.0 |
  | Jupiter | 69,911 | 9.9250 | 0.16 at 1 bar, 27 |
  | Saturn | 58,232 | 10.656 | 0.19 at 1 bar, 59.5 |
  | Uranus | 25,362 | -17.24 | 0.42 at 1 bar, 27.7 |
  | Neptune | 24,622 | 16.11 | 0.45 at 1 bar, 19.7 (the sheet gives 19.1 to 20.3; midpoint) |
  | Pluto | 1188 | -153.2928 | (1e-5 bar: left out) |

  Saturn's ring: the Saturnian Rings Fact Sheet, C ring inner edge 74,658 km to A ring outer edge 136,780 km,
  expressed in Saturn mean radii (the engine's ring unit). (The overview page gives Venus -5832.5 h; the Venus page
  -5832.6 h, which is used.)
- **AU**: IAU 2012 Resolution B2, 149,597,870,700 m exactly.

## Choices

**Frames and the starting state.** `realSystem` is exactly the contract: Horizons row 0 in m and m/s, shifted by
the engine's `NBody.toBarycentric` so the 11 bodies' mass-weighted mean position and velocity are zero, then mapped
(x, y, z) -> (x, z, -y) into the game frame. The mapping only permutes and negates, so the game and ecliptic states
are the same numbers (tested bit for bit). The shift is 112 km in position and 1.4e-5 m/s in velocity (Horizons' barycentre
includes the asteroids and the rest, the model's does not); relative states are untouched to round-off (tested).

**REAL_DEFS** is the engine's DEFS shape, so `buildSystem(REAL_SYSTEM_DATA)` gives a live system of the real bodies
on the engine's conic rails. Each `orbit` is the osculating element set at the epoch of the body relative to its
parent's centre, derived from the Horizons states with **mu = GM(parent)**, the mu the engine's rails use
(`bodies.js`: `Orbit.fromElements(el, parent.gm)`). The derivation uses the engine's own `Orbit.fromState` and reads
i, lan, argp off its perifocal basis in the engine's convention (degrees, standard Z-up angles, which here are
ecliptic angles), so rails at t = 0 give back the Horizons relative state to 4e-15 (tested to 1e-13). Away from
t = 0, rails are two-body conics: no perturbations, and the period comes from GM(parent) alone and the osculating a: the Moon's rails period is
27.754 days against the real sidereal month of 27.322 days, so the rails Moon drifts by about 6 degrees a month. The true motion is the n-body one (`realSystem` + `bakeSolar` or
the engine's `NBodyEphemeris`).
Do not pass `REAL_DEFS` to the engine's `systemFromDefs` expecting the Horizons states: its convention C1 treats the
elements as subtree-barycentre orbits with a different mu.

**Game defaults (not physical data), marked as such in `system.js`:**
- `surface`: the engine draws only its procedural surfaces, keyed by the stock fictional bodies, so each real body
  borrows one: Sun helion, Mercury cindra, Venus murk, Earth verda, Moon pell, Mars rusk, Jupiter / Uranus /
  Neptune thal, Saturn orrin, Pluto quell. `seed`, `sciMult` and Earth's `seaLevel` are copied from that stock body;
  `spaceBorder` is the stock body's spaceBorder / radius times the real radius; `blurb` and colours are written for
  the game.
- `relief`: must bound the terrain the borrowed surface draws. Four surfaces scale their craters with the radius, so
  at the real radii their terrain is far taller than the stock relief (measured on 20,000 directions: Mercury -53 to
  +30 km, Moon -35 to +22 km, Mars -39 to +18 km, Pluto -25 to +12 km). For those four the relief is the stock
  relief times radius / stock radius, which bounds it (tested on 4000 directions per body). **That terrain is not
  real topography**: the real Moon spans about -9 to +11 km. Real terrain is not done.
- Atmosphere top (`atmo[0]`): Earth 100 km (the Kármán line, an FAI convention). Every other world's top is where
  its exponential density falls to Earth's model density at 100 km, height = H ln(rho0 / (1.217 e^(-100/8.5))):
  Venus 250 km, Mars 82 km, Jupiter 263, Saturn 590, Uranus 296, Neptune 212 km. A stated rule, not published data.
  `airGas`: air for Earth, CO2 for Venus and Mars, the engine's H2/He for the giants. `atmoColor`, `oxygen`, `ocean`
  are game flags.
- Not represented, because the engine has no field for them: axial tilt (every body spins about the ecliptic
  normal), the rotation phase at the epoch (`rot0` is 0), oblateness, Pluto's thin air.
- `REAL_SYSTEM_DATA` has `home: null` and no sites: the stock sites are the fictional Starwright layout on Verda.

## Step and sample spacing

`bakeSolar` defaults: **h = 300 s, sampleDt = 3600 s** (12 steps per sample, so the same values also suit the
engine's `NBodyEphemeris({ sys })`, which needs a whole number of steps per sample, and give bit-identical tables:
tested).

**Step.** Step halving at 2097-08-10 (position relative to the parent, h against h/2):

| h vs h/2 (s) | Mercury | Venus | Earth | Moon | Mars | Jupiter .. Pluto |
| --- | --- | --- | --- | --- | --- | --- |
| 4800 vs 2400 | 1.8e-2 m | 2.7e-4 | 1.2e-3 | 6.1e-2 | 0 | 0 |
| 2400 vs 1200 | 3.9e-4 | 9.8e-5 | 4.6e-4 | 4.7e-2 | 2.2e-4 | 0 |
| 1200 vs 600 | 6.2e-4 | 7.3e-4 | 4.7e-4 | 2.3e-2 | 3.7e-4 | 0 |
| 600 vs 300 | 2.0e-3 | 4.9e-4 | 6.0e-4 | 3.3e-2 | 1.1e-4 | 0 |
| 300 vs 150 | 1.9e-3 | 2.6e-4 | 2.2e-4 | 2.0e-2 | 3.1e-5 | 0 |

(0 means below one unit in the last place of the coordinates, ~1e-4 m.) Truncation shows only at h = 4800 s and
above (Mercury 1.5 m at 9600 vs 4800, 1.8 cm at 4800 vs 2400: the factor 83 of a sixth-order method). From 2400 s
down the differences have no trend: the round-off floor, millimetres for planets and 2 to 6 cm for the Moon. So at
h = 300 s the integration error at the end of the span is centimetres, ten million times below the model error
against Horizons (below). h = 300 s is the contract's value and is kept; h = 1200 s would give the same accuracy at a
quarter of the cost (worth considering for runtime baking).

**Sample spacing.** Read-back error of quintic Hermite, one year from the epoch, against a table at half the
spacing on the same step grid (so the difference is the interpolation alone):

| sampleDt (s) | Moon about Earth | Mercury about Sun | whole span, raw |
| --- | --- | --- | --- |
| 1800 | 4.8e-5 m | 3.1e-5 m | 80 MB |
| 3600 | 5.0e-5 m | 3.1e-5 m | 40.1 MB |
| 7200 | 5.2e-5 m | 3.1e-5 m | 20.1 MB |
| 14,400 | 1.8e-4 m | 1.9e-4 m | 10.0 MB |
| 28,800 | 1.1e-2 m | 1.1e-2 m | 5.0 MB |
| 43,200 | 0.12 m | 0.13 m | 3.34 MB |
| 86,400 | 7.6 m | 8.2 m | 1.67 MB |

Up to 7200 s this is the round-off floor of barycentric coordinates (the ulp of 1.5e11 m is 3e-5 m); beyond, the
error grows as dt^6 (factor 11 from 28,800 to 43,200 s, 1.5^6 = 11.4; factor 63 from 43,200 to 86,400 s).
Velocity read-back is 1e-8 to 1e-7 m/s up to 43,200 s.

**The whole span** (2089-01-01 .. 2097-09-01, 3165 days, h = 300 s, sampleDt = 3600 s): 911,520 steps in 4.6 to
5.2 s wall; 75,961 samples, 40.1 MB raw (53.5 MB as JSON); max |dE/E| 9.7e-16 and max |dL|/|L| 4.1e-16 at the
samples (round-off: the scheme is symplectic).

**For the browser, two ways (recommendation):**
1. *Ship a table at sampleDt = 43,200 s*: 3.34 MB raw, 4.46 MB as the engine's JSON, 3.27 MB gzipped (float64 does
   not compress much). Read-back 0.13 m on the Moon and Mercury, a million times below the model error. This is the
   recommended shipped size; 40 MB at 3600 s is not worth shipping.
2. *Bake at runtime* with the engine's `NBodyEphemeris(null, { sys: realSystem(), h, sampleDt: 3600 })`: nothing to
   download; the first read far from the epoch integrates up to it (2097-08-10: 4.1 s at h = 300 s, 0.96 s at
   h = 1200 s, cloud machine), then 5.7 ms (h = 300) or 1.1 ms (h = 1200) per new 4-day chunk; it holds about
   2.5 MB of checkpoints once it has been to the end. The first-jump cost is the question on a Mac browser: not
   measured there.

With the Interloper in the system the read-back near its closest approach must be measured again: its motion there
may be faster than the Moon's or Mercury's, which set the numbers above.

## Measured limits against JPL Horizons

Error of the position relative to the parent (heliocentric for the planets and barycentres, geocentric for the
Moon), 11-body point-mass Newtonian model, engine `NBody`, yoshida6, h = 300 s, from `realSystem()`:

| Date | Mercury | Venus | Earth | Moon (geocentric) | Mars | Jupiter | Saturn | Uranus | Neptune | Pluto | worst planet, rad |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2089-07-01 | 291 km | 53 | 30 | 12.4 | 6.2 | 0.10 | 0.04 | 0.03 | 0.05 | 0.05 | Mercury 6.1e-6 |
| 2090-01-01 | 504 | 97 | 61 | 24.5 | 30 | 0.45 | 0.16 | 0.09 | 0.19 | 0.19 | Mercury 9.3e-6 |
| 2091-01-01 | 773 | 176 | 122 | 50.6 | 35 | 2.0 | 0.53 | 0.30 | 0.70 | 0.74 | Mercury 1.2e-5 |
| 2092-01-01 | 1004 | 279 | 183 | 72.7 | 88 | 4.8 | 0.96 | 0.53 | 1.4 | 1.6 | Mercury 1.4e-5 |
| 2093-01-01 | 1467 | 363 | 243 | 101.7 | 70 | 8.8 | 1.4 | 0.63 | 2.1 | 2.6 | Mercury 2.2e-5 |
| 2095-01-01 | 3632 | 550 | 365 | 145.1 | 107 | 18.4 | 3.5 | 0.42 | 3.6 | 5.0 | Mercury 7.6e-5 |
| 2097-01-01 | 3652 | 734 | 490 | 187.4 | 151 | 24.1 | 7.3 | 0.58 | 6.4 | 8.8 | Mercury 6.2e-5 |
| 2097-08-10 | 3821 | 789 | 498 | 196.4 | 245 | 24.5 | 8.5 | 0.81 | 7.1 | 10.1 | Mercury 6.3e-5 |

The unit test pins these at 1.2 x measured + 1 km per body and epoch (reasoning in the test).

**Where the error comes from (INFO measurements, the model is not changed).** A home-made copy of the yoshida6 step
on the engine's force routine, with extra terms added (scratch code, not shipped), from the same starting state:
- adding the Sun's first post-Newtonian (Schwarzschild, PPN beta = gamma = 1) acceleration on every body cuts the
  2097-08-10 errors to Mercury 115 km (from 3821), Venus 5.0 (789), Earth 3.1 (498), Mars 0.4 (245). Solar
  relativity is essentially all of the planets' error. The cause is not only Mercury's perihelion advance: a
  Newtonian orbit started from a relativistic state has a slightly different mean motion (order GM/(c^2 a), 1e-8),
  which builds up along the track for every planet.
- the Moon's geocentric error is not relativity (196.4 -> 196.0 km). Adding Earth's J2 (IERS 2010: J2 = 1.0826359e-3,
  a = 6,378,136.6 m, pole at the J2000 obliquity) cuts it to 33.7 km at 2097-08-10 (1.9 km at half a year). The rest
  (tides, the Moon's own figure, the Sun's and other bodies' finer terms) is not separated.
- not separated either: the asteroids (with the rest, they put the 11 bodies' barycentre 112 km from Horizons') and the outer planets' moons
  lumped into barycentres; the GR test shows they are small over this span for the inner planets.

## Not done

- No relativity, no J2, no asteroids: the contract fixes a point-mass Newtonian model; the cost of that is the table
  above. Adding the Sun's 1PN term and Earth's J2 would cut the errors by 10 to 160 times, but would need the
  engine's integrator to change (velocity-dependent force), which is out of scope here.
- Real topography, axial tilts, rotation phases, oblateness, real launch sites on Earth.
- Nothing has been run on the Mac or in a browser: wall times are the cloud machine's, the browser modules were only
  loaded by Node.
