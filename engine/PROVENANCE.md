# Where this engine came from

Copied 5 December 2026 into the private Noah Protocol project. Ex Uno and Starwright are two separate apps;
this copy reuses Starwright's code (Jerry Smith's own, MIT licence, see LICENSE) and is developed here from now on.
Nothing here goes back to Starwright.

- Source: jsmith0475/Starwright commit 48eac72 (engine seams, n-body core), read only.
- Added here: phase E3, flying in n-body gravity (docs/NBODY_FLIGHT.md): js/core/nbody/flight.js and targeting.js,
  the map's numeric path (js/ui/map/nbody.js, mapview.js), the new-game gravity choice, the Lagrange Point scenario,
  verification group 16 (tests/verify/checks_nbflight.mjs, ref_nbody.mjs additions), unit and browser tests.
- Private: no hosting, no public repository.
