# Left for the engine phases (not faked here)

| Piece | Waits on | Today in the preview |
| --- | --- | --- |
| Real lifts flying from the sites to the fleet orbits | E3 (fly in n-body, in progress) and E5 (real Earth and Solar System) | Console shows the kit's sample schedule and its own "Site N" names; the Orbital track screen shows the Ex Uno lift sites and holding orbits, drawn only |
| The schedule, manifests, turn-round, last safe day | E6 scheduler, then X3 | Kit sample data, labelled on screen as invented |
| Interloper in the physics | E6 rogue body; numbers from Jon Hill | Qualitative mentions in records only; no numbers anywhere |
| Utu | Jon Hill says what it is | Timeline entry only; kept out of physics |
| GEM drive | X4, and only if wanted; labelled fiction, out of `npm run verify` | Named in the glossary only |
| Lifter and fleet ship shapes | X4, after designs from Jon Hill | Not drawn |
| Console using Ex Uno site names | Done 5 Dec 2026 in this app's own kit copy: `consoleScreen` takes `mapData` | The preview console shows the nine lift sites |
| Phone layout | Kit screens are desktop layouts; a narrow layout is a kit change | Timeline and records read fine on a phone; console and map overflow |

## The game (game/), 5 Dec 2026
| Piece | Waits on | Today in the game |
| --- | --- | --- |
| Launch windows and rendezvous | Partly done 5 Dec 2026: `core/rendezvous_nbody.js` (same contract). Still waiting: a flown ascent and transfer in the engine (E3) in place of the stated allowances | Desk: n-body provider. Fleet orbits propagated offline (RK4, Earth J2 + Moon + Sun from an n-body bake of the real Solar System started from JPL Horizons on 1 Jan 2097), stored as a 37 kB table (`core/nbody_table.js`, made by `tools/make_nbody_table.mjs`); the lift uses the stub's allowances. `?provider=stub` and the Lift Operations console keep the stub (the console re-anchors ships on scripted orbits the table does not cover). Checked in `tests/verify/nbody.test.js` |
| The Interloper's pull on the fleet | Nothing: it is physically negligible in 2097 | Not modelled, and correctly so: about 20 AU away in 2097, its tidal pull on low orbit is ~2e-13 m/s^2, about 2e-7 of the Moon's tide (even at its 2090 closest approach, 0.1 AU, it was ~2e-7 of Earth's pull). The console's orbit shifts stay scripted and labelled as such |
| The Interloper moving fleet ships | The rogue body in the n-body engine | Scripted, seeded orbit shifts, labelled "scripted, not computed" on screen |
| Drop-ship and fleet ship designs | Jon Hill, or our proposals | Lark and Bulwark classes, five HRT ships: demo defaults, GEM performance labelled fiction |
