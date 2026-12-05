# scenarios/noah-protocol/tests/verify: independent check of the stub window provider

`windows_ref.mjs` is a reference written from first principles. It imports nothing from `scenarios/noah-protocol/core`.
`windows.test.js` compares `scenarios/noah-protocol/core/rendezvous.js` and `scenarios/noah-protocol/core/time.js` against it.

    node --test scenarios/noah-protocol/tests/verify/windows.test.js      # from the repo root, Node 22, built-ins only

Known defects are marked `todo`: they run, print their numbers and show as `# TODO`, but they do not fail the
run. When core is fixed, remove the `todo` option and the test must pass.

## What is checked, with tolerances

| # | Check | Reference | Tolerance and why |
|---|-------|-----------|-------------------|
| 1 | `gmstRad` vs GMST | IAU 2006 (ERA + precession polynomial) and full IAU 1982 (T^2, T^3 terms); both reproduce GMST at J2000 to 1 ms | 0.2 s. The stub drops the T^2 term (about 0.09 s in 2097), and UT1-UTC in 2097 is unknown anyway |
| 2 | Site in the ship's plane at every in-plane launch, 9 sites x 3 orbits x 60 days | Own ECEF->ECI, own J2 node rate, brute-force scan for sign changes of h.r with bisection | 0.01 deg out of plane; launch times within 0.01 min of the brute-force crossing; no missing or extra windows; ascending/descending label correct |
| 3 | J2 node and argument-of-latitude rates | RK4 integration (5 s step) of point mass + J2, started so that the mean radius is R + alt; linear fit over 3 days. Integrator validated on the exact equatorial circular orbit (1e-9) | Node rate 0.5 %. The u-rate is compared by asking what geometric altitude it belongs to: must be within 12 km (the first-order short-period amplitude 1.5 J2 R^2/a). This is the mean-vs-osculating convention, not an error |
| 4 | Azimuth | Direction h x r at the site resolved on local east/north | 0.05 deg (stub rounds to 0.1) |
| 5 | Hohmann dv and half period; ascent = v(200) + 1800 - 465.1 cos(lat) sin(az) | Vis-viva | 1e-6 m/s and 1e-9 min; ascent within rounding (0.5 m/s) |
| 6 | Phasing: re-fly each window (insert at the stated downrange angle, wait, Hohmann) and measure the miss at `arrive - dockingMin` | Mean elements with secular J2 for both bodies; transfer ellipse with its own J2 rates | 5 km for the stub's own assumptions; 50 km (a trim a crew would fly) for the consistent model |
| 7 | Plane-change windows (|lat| > inc) | Golden-section search for the closest approach of the site to the plane | 0.05 min in time; separation equals |lat| - inc to 1e-4 deg; plane dv = 2 v sin(di/2) to rounding |
| 8 | Edge cases and `landing()` | lat = inc exactly; Cape Canaveral 28.49 vs 28.5; equatorial orbit; re-anchored epoch; craft phase at touchdown | see the test names |

## Conventions the reference makes explicit

- Sites are points on a sphere at the stated latitude (as in the stub). A geodetic latitude would move Cape
  Canaveral 0.16 deg; the test prints this.
- Altitudes are heights above 6378137 m. Field constants come from EGM2008 so a typo in core would show.
- "altKm" in the stub behaves as a Brouwer mean altitude: its rates belong to a geometric orbit up to ~10 km lower.
  Harmless as long as every body in a rendezvous uses the same convention (check 6 shows the stub does not).

## Fixes made after the first run (5 Dec 2026)
- Phasing: lift, transfer and ship now all move at their J2 along-track rates (was: lift at Kepler rate; misses up to 3,900 km). Along-track miss now at most 6 km.
- Out-of-plane drift during the wait (up to ~70 km): not removed; its trim cost is added to dv.docking. Checked: covered to within 0.5 m/s. Aiming the launch at the future plane is a later improvement.
- Latitude equal to inclination: one pass, not two at the same minute.
- landing(): touchdown only at a pass the craft can phase to from the ship.
- game.js "burn back to station": the ship's home orbit keeps its original epoch.
- Not changed: the plane-change case still pays the plane change as a separate burn at 200 km; combining it with the transfer would save 130-170 m/s.
