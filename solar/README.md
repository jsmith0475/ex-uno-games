# solar/: the real Solar System, 2089 to 2097

Unofficial fan project (see the repository README). Shared by every scenario.

The real Sun, planets (outer planets as their system barycentres), Moon and Pluto system from NASA JPL Horizons
(DE441) at 2089-01-01 TDB, integrated with the engine's n-body core (point-mass Newtonian). Contract:
`docs/CONTRACT.md`; design, sources and measured limits: `docs/SOLAR.md`.

```sh
npm test                                  # includes solar/tests/unit
npm run verify:solar                      # independent reference (DOP853) vs the game and vs Horizons, ~1 min
npm run bake:solar -- --measure           # bake 2089-2097 and print cost, size, drift, read-back error
```

The FICTION Interloper scenario that uses this lives in `scenarios/noah-protocol/interloper/`. Group D of the
verify suite checks that scenario's arithmetic against the independent reference.
