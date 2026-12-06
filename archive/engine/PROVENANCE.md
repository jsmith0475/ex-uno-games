# Where this engine came from

Copied 5 December 2026 into the Noah Protocol project (private then, public since). Ex Uno and Starwright are two separate apps;
this copy reuses Starwright's code (Jerry Smith's own, MIT licence, see LICENSE) and is developed here from now on.
Nothing here goes back to Starwright.

- Source: jsmith0475/Starwright commit 48eac72 (engine seams, n-body core), read only.
- Added here: phase E3, flying in n-body gravity (docs/NBODY_FLIGHT.md): js/core/nbody/flight.js and targeting.js,
  the map's numeric path (js/ui/map/nbody.js, mapview.js), the new-game gravity choice, the Lagrange Point scenario,
  verification group 16 (tests/verify/checks_nbflight.mjs, ref_nbody.mjs additions), unit and browser tests.
- Added 6 December 2026, the Noah Protocol flight page: js/np/np.js and css/exuno.css (the game's own layer over the
  flight screen: its look, the mission card, the guidance button, touch controls), three lifts in
  js/core/scenarios.js (NP_SCENARIOS, kept off the scenario picker), a rendezvous program on the flight screen's
  guidance list (js/ui/flight.js), and a hook in js/main.js that starts a lift when the address carries ?np=.
- Storage names: every browser storage key was renamed from `starwright.*` to `exuno-np.*` (and the n-body cache
  and base store likewise). This page is served from the same web origin as Starwright itself, and with the old
  names the two games would have overwritten each other's saves.
- Hosting: only through the Noah Protocol site build (tools/build-site.mjs at the repository root), which serves
  this folder's index-equivalent, css/, js/ and media/flora/ under flight/, reachable only as a lift.
