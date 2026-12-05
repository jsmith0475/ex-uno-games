# Flying in n-body gravity

Design note for roadmap item 7, second phase (E3). Phase E2 (`docs/NBODY.md`) built the n-body core: the
integrator, the self-consistent starting states (convention C1), the ephemeris baker and the independent
reference. This phase lets a player fly in it. It is **opt-in**: a new game chooses "Gravity: patched conics"
(the default, unchanged) or "Gravity: n-body". Nothing changes for a player who does not choose it, and
`tests/tools/flight_digest.mjs` stays byte-identical in conic mode.

Status: built (5 December 2026). This copy lives in the private Ex Uno project, not in Starwright.

**Rails step, as built.** Nodes sit on a fixed grid from the rails entry time (period / N, N set by the
strength of the outside pull, 16 to 128). A step whose osculating conic passes close to the body (a low
periapsis on an eccentric orbit) is cut into 2^m equal substeps, m chosen only from the node's own state, so the
path is still the same at every warp rate. Without the cut, an orbit of eccentricity 0.97 from a 120 km periapsis
was 358 m off the reference after 2 hours; with it, 1.5 mm (verification group 16a).

## Requirements

Numbered so tests and the pull request can name them. Each open question has a default; defaults are the
writer's, not Jerry's decisions.

### A. The model in n-body mode

- **A1 Bodies.** Every body moves under the n-body core from C1 states at t = 0, through an ephemeris provider
  (`NBodyEphemeris`) registered on the system exactly like `ConicEphemeris`. The same ut always gives the same
  body positions, however that ut was reached (always integrated from t = 0 on the same fixed grid; cached in
  chunks with checkpoints so any ut is reached in bounded time).
- **A2 Pull on a vessel.** `NBodyGravity`: the central pull of the vessel's current body plus the tidal pull of
  every other body (pull on the vessel minus pull on the body's centre), so the body-centred frame stays exact.
  `perturbs` is true. It plugs into the existing gravity seam, so powered and atmospheric flight (the 20 ms
  kick-drift-kick step in `vessel.js`) feel it with no other change.
- **A3 Rails ("symplectic rails").** `NBodyTrajectory`, behind the trajectory-provider seam. A rails vessel is a
  test particle integrated in its current body's frame by a Wisdom-Holman style split: an exact Kepler drift about
  the current body and kicks from the tidal term of A2, composed to higher order. Its steps sit on a fixed grid
  from the moment it went onto rails, so **the path does not depend on the warp rate**: states between grid
  nodes come from a partial step from the node before. With no other bodies the path is the conic exactly.
- **A4 Boundaries.** The current body changes at sphere-of-influence crossings as before, but only as a change of
  frame: position and velocity carry over exactly (no conic is rebuilt). Atmosphere entry and impact end rails as
  before. Events are found on the integrated path to within 1 ms.
- **A5 Read-outs.** Apoapsis, periapsis, inclination and period shown in n-body mode are **osculating**: the conic
  that the vessel's current state would follow about its current body. The HUD and map say so ("osculating").
  `vessel.orbit` on rails is kept as the osculating orbit at the last state given.
- **A6 Saves.** The gravity mode is stored in the save and restored on load. A save made before this change loads
  in conic mode. Changing mode inside a running game is not offered (bodies would jump).

### B. The map

- **B1 Numeric path.** In n-body mode the map draws the vessel's predicted path from the same cached integration the
  rails use (one source of truth), not a conic. Default horizon: until an event, or 1.5 osculating periods, or 60
  days, whichever is first; at most 4,000 points drawn.
- **B2 Caching.** The path is recomputed only when the vessel's state changes (`_stamp`), a node is added, moved or
  removed, or the horizon runs out; never every frame.
- **B3 Nodes.** A maneuver node's preview is integrated from the node's state with its burn applied as an impulse.
- **B4 Conic overlay.** A toggle draws the old conic beside the true path, faint, so a player can see where the
  conic is wrong. Default off.

### C. Targeting by iteration

- **C1** "Refine node" corrects a maneuver node so the numeric path meets a target: periapsis altitude at a target
  body (default), or a position. It starts from the conic plan and iterates (Newton on finite differences of the
  numeric propagation, damped), at most 12 iterations.
- **C2** It reports what happened: converged in k iterations with the miss left, or did not converge and why. It never
  claims success it did not reach.

### D. A scenario

- **D1** "Lagrange point" scenario (n-body mode): a probe placed near the leading Lagrange point (L4) of a
  planet-moon pair whose mass ratio allows stable motion there, on a tadpole orbit. Default pair: Verda and Pell
  (mass ratio about 0.018, under the 0.0385 limit). If the Sun's pull breaks the tadpole there, the default falls
  back to Helion and Thal, and this note says so with the measurement.

### E. Checks

- **E1** Verification group 16 (`tests/verify/checks_nbflight.mjs`), against the independent reference
  (`tests/verify/ref_nbody.mjs`, written by a different agent): rails against the reference at every warp rate;
  the path predicted on the map against the path actually flown; agreement with conics where conics are good
  (a two-body system: identical to round-off); powered flight with the tidal term against the reference; the L4
  tadpole stays bounded and L1 drifts away, in the game and in the reference; targeting converges within the
  stated iterations on a fixed case set and says so when it does not.
- **E2** Unit tests for each new module.
- **E3** A browser suite (`tests/e2e/nbody.mjs`): new game in n-body mode, map path drawn, node preview, refine node,
  the scenario loads, no console errors.
- **E4** Conic mode untouched: `flight_digest.mjs` byte-identical, fleet report unchanged, all earlier checks pass.

## Files and who owns them

| Owner | Files |
| --- | --- |
| Core | `js/core/nbody/flight.js` (NBodyEphemeris, NBodyGravity, NBodyTrajectory, `setGravityMode`), small hooks in `js/core/world.js` and `js/core/bodies.js`, `tests/unit/nbody_flight.test.js` |
| Reference and checks | `tests/verify/checks_nbflight.mjs`, additions to `tests/verify/ref_nbody.mjs` (test particles, restricted propagation), `tests/verify/run.mjs` (one line) |
| Map and screens | `js/ui/mapview.js` and its helpers, the new-game choice, HUD labels, the scenario, `js/ui/whatsnew.js`, `tests/e2e/nbody.mjs` |
| Targeting | `js/core/nbody/targeting.js`, `tests/unit/nbody_targeting.test.js` |

## Core contract (`js/core/nbody/flight.js`)

```js
setGravityMode(system, mode, { world })   // mode 'conic' | 'nbody'; swaps system.ephemeris, system.gravity and
                                          // world.trajectory; every Body's ephemeris follows. Returns the mode.
gravityMode(system)                       // 'conic' | 'nbody'
class NBodyEphemeris   // ephemeris-provider contract (docs/ENGINE_SEAMS.md); .table(t) gives the chunk in use
class NBodyGravity     // gravity-model contract; perturbs = true
class NBodyTrajectory  // trajectory-provider contract, plus:
  enter(vessel, t)                       // called by World._enterRails: starts a new path at t
  path(vessel, t0, t1, maxPoints)        // [{ t, body, pos, vel }] sampled from the cached integration
propagate(body, pos, vel, t0, t1, opts)  // stand-alone numeric propagation of a test particle starting in `body`'s
                                         // frame; crosses boundaries; returns { t, body, pos, vel, endType, samples }
                                         // `opts`: { samples: n, stopAt: (state) => bool }. The map preview and
                                         // targeting use this; rails use the same stepper.
```
