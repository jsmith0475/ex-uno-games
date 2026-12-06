# solar/ contract (shared by the builders and the independent reference)

Everything here is SI (m, s, m^3/s^2) unless a name says km. Code lives in `noah-protocol/solar/`.
The engine (`noah-protocol/engine/`) is READ ONLY for this work: import from it, never edit it.

## Time
- Game time `t` = seconds of TDB since the epoch **JD 2484052.5 TDB = 2089-01-01 00:00 TDB**. `t = (JD - 2484052.5) * 86400`.
- Span baked for the game: 2089-01-01 to **2097-09-01** (JD 2487217.5). 10 August 2097 is JD 2487195.5.
- Dates shown to players are TDB (about 69 s from UTC, ignored and stated).

## Data
- `solar/fixtures/hz_raw.json`: JPL Horizons (DE441) states fetched 5 Dec 2026 from the Horizons API, Solar System
  Barycentre centre, ecliptic and mean equinox of J2000 (ICRF), TDB, km and km/s; rows `[JD, x, y, z, vx, vy, vz]` at the
  9 dates in `dates` (row 0 is the epoch). Bodies: sun 10, mercury 199, venus 299, earth 399, moon 301, and the system
  barycentres mars_bary 4 ... pluto_bary 9.
- GM (km^3/s^2, DE440, ssd.jpl.nasa.gov/astro_par.html): sun 132712440041.279419, mercury 22031.868551, venus 324858.592,
  earth 398600.435507, moon 4902.800118, mars_bary 42828.375816, jupiter_bary 126712764.1, saturn_bary 37940584.8418,
  uranus_bary 5794556.4, neptune_bary 6836527.10058, pluto_bary 975.5.
- `scenarios/noah-protocol/interloper/data/interloper_default.json`: the FICTION Interloper default and its exact defining conditions.

## Model
- Point-mass Newtonian gravity, every body pulls every other. No relativity, no asteroids, no J2/tides (stated limits).
- Initial states: Horizons row 0, converted to m and m/s, then shifted so the barycentre of the bodies in the model is at
  rest at the origin (subtract mass-weighted mean position and velocity).
- The Interloper (when present) is a 12th body, id `interloper`, parent `sun`, GM = mass_jupiters * gm_jupiter. Its epoch
  state is the one that makes the full model (all 12 bodies, from the Horizons epoch states of the other 11) meet the
  conditions in the JSON at t_ca, to |position residual| < 1 m and |velocity residual| < 1e-6 m/s. The barycentre shift is
  applied AFTER adding the Interloper (so all 12 bodies' barycentre is at rest at the origin) and the conditions are on
  relative quantities, which the shift does not change.

## Frames
- `ecliptic`: the Horizons frame, Z-up.
- `game`: the engine's Y-up frame: (x, y, z)_ecliptic -> (x, z, -y)_game (as engine/js/core/nbody/initial.js does).

## Public API (solar/js), for the game and for the checks
- `constants.js`: `EPOCH_JD_TDB`, `END_JD_TDB`, `DAY`, `AU` (m), `jdToT(jd)`, `tToJd(t)`, `dateToT('YYYY-MM-DD[THH:MM[:SS]]')` (treated as TDB).
- `system.js`: `BODY_IDS = ['sun','mercury','venus','earth','moon','mars','jupiter','saturn','uranus','neptune','pluto']`
  (mars..pluto are the Horizons system barycentres). `realSystem({ frame = 'game' } = {})` returns the engine's n-body
  system shape `{ ids, parents: Int32Array (index, -1 for the sun; moon -> earth, every other -> sun), gms: Float64Array,
  state: Float64Array(6N), t: 0, frame }`. Also `REAL_DEFS`: a DEFS-shaped body table (engine/js/core/systemdata.js
  shape) of the real bodies for buildSystem.
- `interloper.js`: `DEFAULT_INTERLOPER` (the JSON), `interloperSystem(params = DEFAULT_INTERLOPER, { frame = 'game' } = {})`
  returns the same shape with 12 bodies (interloper last) plus `solve: { iterations, residualPos, residualVel }`.
- `bake.js`: `bakeSolar(sys, { t1, h = 300, sampleDt })` returns the engine's `EphemerisTable` (engine/js/core/nbody/ephemeris.js).
