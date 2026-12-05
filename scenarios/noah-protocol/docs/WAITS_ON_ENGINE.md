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
| Launch windows and rendezvous | An n-body rendezvous provider with the contract in `scenarios/noah-protocol/core/rendezvous.js` | Stub provider: two-body + J2 geometry, checked independently in `scenarios/noah-protocol/tests/verify/` |
| The Interloper moving fleet ships | The rogue body in the n-body engine | Scripted, seeded orbit shifts, labelled "scripted, not computed" on screen |
| Drop-ship and fleet ship designs | Jon Hill, or our proposals | Lark and Bulwark classes, five HRT ships: demo defaults, GEM performance labelled fiction |
