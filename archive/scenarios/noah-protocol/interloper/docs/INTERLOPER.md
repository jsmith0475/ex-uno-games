# The Interloper (rogue planet scenario)

> **FICTION.** The Interloper's existence, mass and path are invented demo defaults layered on the real Solar
> System model. They were proposed by the build, not decided by Jerry or by the story's owner (Jon Hill), and
> Ex Uno's public lore gives no mass, path or dates. Everything else here (the other 11 bodies, Newtonian
> gravity, the integrator) is the real model of `docs/CONTRACT.md`. Replace the default freely.

Files: `js/interloper.js` (default, solve, guard), `js/drift.js` (measures), `tools/interloper_report.mjs`
(full report of the default), `tools/interloper_scan.mjs` (mass x distance scan), `tests/unit/interloper.test.js`.
All numbers below were measured on the cloud test machine, 5 December 2026 (Node 22). Nothing was run on a Mac.

## The default (version 2) and why

Source of truth: `data/interloper_default.json` (`"version": 2`). `DEFAULT_INTERLOPER` in `js/interloper.js` is a
copy (so the module loads in a browser), and a unit test checks that the two match field by field.

| Parameter | Value |
| --- | --- |
| Mass | 3 Jupiter masses, GM = 3 x 126,686,531.9 km^3/s^2 = 3.80060e17 m^3/s^2 |
| Radius (for the guard only) | 71,492 km |
| Closest approach to Earth, t_ca | 2090-06-01 00:00 TDB (JD 2484568.5, t = 44,582,400 s) |
| Closest-approach distance d_ca | 0.1 AU = 14,959,787 km |
| Miss direction u (Interloper relative to Earth at t_ca) | [+0.877312618, +0.479919338, 0]: **ahead of Earth** |
| Speed relative to Earth at t_ca | 47 km/s, direction w unchanged from v1 |

**Why v2.** The lore has a "Great Freeze" in 2092. Version 1 (below) pulled Earth inward and warmed it. Jerry chose
"cool Earth" (5 December 2026). Version 2 keeps the date, the distance, the speed and the direction of the relative
velocity, negates the miss direction u (the Interloper now passes 0.1 AU **ahead** of Earth, so it pulls Earth
forward along its orbit, which raises the orbit) and lowers the mass from 5 to 3 Jupiter masses to bring the
sunlight change near 10 %. **The mass and the distance are still demo defaults, not Jerry's decision.**

**Version 1 (replaced).** 5 Jupiter masses, miss direction u = [-0.877312618, -0.479919338, 0] (behind Earth), all
else as v2. It pulled Earth inward: Earth-Moon barycentre a -6.29 %, e +0.087, year about 34 days shorter, mean
sunlight +14.9 % in 2092 (+8 to +22 % in every year after the pass). That is the opposite of the lore's Great
Freeze, so it was replaced. (v1 also had a design-intent claim of v_inf ~19 km/s; 16.65 km/s was measured.)

**Design intent (JSON, v2) against the measurements below:**

| Claim in the JSON | Measured (v2) | |
| --- | --- | --- |
| Falls from high ecliptic north, inclination ~72 deg | i = **72.05 deg** (heliocentric osculating, at the epoch and at t_ca) | matches (the JSON first said ~76 deg, which was v1's 75.7; corrected) |
| Passes 0.1 AU ahead of Earth on 2090-06-01 | 0.1000 AU on 2090-06-01, on the +u side | as intended |
| Earth's semi-major axis about +5 % | **+5.34 %** (+7,989,000 km), one year after t_ca | as intended |
| Eccentricity about 0.04 | **0.0404** (real 0.0167; change +0.0237) | as intended |
| Mean sunlight drops about 9-11 % from 2091 on | **-9.3 % (2091) to -10.7 % (2097)**; -9.50 % in 2092 | as intended |
| Moon-orbit tide about 3 % of Earth's pull | **2.92 %** at the measured 371,543 km (3.24 % at 384,400 km) | as intended |
| Low Earth orbit tide about 2e-7 | **1.77e-7** | as intended |

Not stated in the JSON, measured: heliocentric hyperbolic excess speed **v_inf = 9.65 km/s** (e = 1.088), perihelion
**q = 0.837 AU** on 2090-06-23 (three weeks after the Earth pass), unbound (24.4 AU from the Sun on 2097-09-01,
still e = 1.088). Lore places the Interloper's Intervention in 2090.

## The exact defining conditions

At t_ca, in the full 12-body model (the 11 real bodies from their Horizons epoch states, plus the Interloper):

    r_I(t_ca) - r_E(t_ca) = d_ca * u        v_I(t_ca) - v_E(t_ca) = v_rel * w

in the ecliptic J2000 frame of the Horizons fixture, with w = w/|w|, u = u - (u.w) w, u = u/|u|:

    u = [0.877312618, 0.479919338, 0.000000000]     w = [-0.246190166, 0.450045918, -0.858399134]   (u.w = 1e-17)

Relative velocity is perpendicular to relative position at t_ca, so t_ca is exactly a stationary point of the
Earth-Interloper distance (it is a minimum: tested). Contract tolerances: |position residual| < 1 m,
|velocity residual| < 1e-6 m/s. The barycentre shift (all 12 bodies at rest at the origin) is applied after the
Interloper is added; the conditions are relative, so the shift does not change them.

## How the epoch state is solved

- Unknown: the Interloper's 6-vector at the epoch (2089-01-01 TDB). Residual: the two conditions after integrating
  the full 12-body system (shifted to its own barycentre) from the epoch to t_ca with the engine's `NBody`,
  `yoshida6`, fixed step **h = 300 s** (the bake's default step).
- First guess, as specified: run the no-Interloper model to t_ca, place the Interloper on that Earth state per the
  conditions, integrate the whole 12-body system back to the epoch.
- Damped Newton: forward finite-difference Jacobian (perturbations 1 km and 0.1 mm/s) computed with 6 extra
  integrations at a coarser step (1200 s: it only steers; the residual is always evaluated at 300 s, so this costs
  iterations, never accuracy). The Jacobian is reused while the residual falls by more than 3x per step and rebuilt
  otherwise; a step that does not lower the merit |dr|/1 m + |dv|/(1e-6 m/s) is first retried with a fresh Jacobian,
  then halved. The iteration aims 1000x below the contract tolerances.
- Fallback for strong encounters: mass continuation (solve with half the mass, start from that; recursive).
- Warm start: the solved default is stored in `interloper.js` (relative to the Sun). It is never trusted, only used
  as the Newton starting point: the residual is re-measured in the model as it is, and Newton runs if it is not met.
  The v2 warm start was produced by solving from the cold (integrate-back) guess, with no warm start, and printing
  the result with `node scenarios/noah-protocol/interloper/tools/interloper_report.mjs --warm`.

**Solved epoch state** (2089-01-01 00:00 TDB, ecliptic J2000, relative to the Sun's centre):

    r = [-282,453,856.744, 198,585,874.437, 1,006,777,351.811] km     (7.11467 AU)
    v = [3.000636294, -8.545575412, -16.160632245] km/s

In the returned 12-body barycentric state: r = [-281,170,797.282, 198,035,131.902, 1,003,905,201.617] km,
v = [2.988000366, -8.513070171, -16.114518197] km/s. Heliocentric osculating orbit (Sun + Interloper two-body):
e = 1.0876, q = 0.837 AU, i = 72.05 deg, v_inf = 9.65 km/s, unbound.

**Solve statistics.** From the integrate-back guess (|dr| = 5.95e5 km, |dv| = 0.80 km/s): 9 Newton iterations,
17 integrations to t_ca, 1 Jacobian, 9.8 s. Final residual |dr| = 3.8e-4 m, |dv| = 5.5e-11 m/s. From the warm
start: 0 iterations, 1 integration, 1.3 s, same residual. The guard's own run of the returned system re-measures the
residual at t_ca and gets the same numbers.

**Step convergence** (`interloper_report.mjs --halving`). The solved state re-integrated at h/2 and h/4 moves the
residual by 7.6e-6 m and 7.3e-12 m/s (h to h/2) and 7.6e-6 m and 1.9e-11 m/s (h/2 to h/4): both at the round-off
floor of 1e12 m coordinates. Solving again from scratch at h = 150 s (9 iterations, residual 3.7e-4 m) gives an
epoch state 0.8 mm and 1.7e-11 m/s from the h = 300 s one. Headline effects between h = 300 s and h = 150 s:
Earth's a change 7,989,050,385 m at both (differs by 0.15 mm); Earth's position difference at the end differs by
0.4 mm out of 3.1e11 m; the Moon's e change after a year by 7e-14; the Moon's position difference by 0.4 mm after a
year and 15 mm at the end; 2092 mean insolation by 3e-16. The GEO test orbit, the fastest thing integrated, moves
by 2.2 m out of 304 km after 8.7 years; the 100,000 km orbit by 0.26 m out of 1,160 km.

## Guard

The solved Interloper is run over the whole game span, 2089-01-01 to 2097-09-01, at h = 300 s. It fails loudly
(throws `INTERLOPER GUARD FAILED`) if the Interloper comes within 20 x (R_body + R_Interloper) of any body, inside a
system barycentre's moon system (outermost major moon's orbit: the point mass stops being a valid model), or where
the encounter time scale tau = min(d / v_rel, sqrt(d^3 / GM)) is under 100 steps (sixth-order error per encounter
~ (h/tau)^6, so 100 steps keeps it near 1e-12). Default: OK.

| Body | Minimum distance (km) | AU | Date | v_rel km/s | Limit (km) | min tau/h |
| --- | ---: | ---: | --- | ---: | ---: | ---: |
| sun | 125,129,048 | 0.8364 | 2090-06-23 | 47.12 | 15,343,840 | 8,851 |
| mercury | 143,662,626 | 0.9603 | 2090-07-05 | 79.41 | 1,478,650 | 5,635 |
| venus | 132,416,366 | 0.8851 | 2090-06-23 | 65.83 | 1,550,876 | 6,693 |
| earth | 14,959,787 | 0.1000 | 2090-06-01 | 47.00 | 1,557,403 | 1,061 |
| moon | 14,869,648 | 0.09940 | 2090-05-31 | 46.92 | 1,464,588 | 1,056 |
| mars | 238,313,111 | 1.593 | 2090-09-02 | 44.12 | 1,497,764 | 18,003 |
| jupiter | 640,743,681 | 4.283 | 2090-05-07 | 37.28 | 2,859,680 | 50,978 |
| saturn | 570,858,748 | 3.816 | 2091-12-24 | 23.46 | 3,560,820 | 80,997 |
| uranus | 2,952,795,106 | 19.74 | 2090-09-01 | 28.88 | 1,941,020 | 228,328 |
| neptune | 4,273,969,165 | 28.57 | 2089-01-01 | 18.11 | 1,925,120 | 298,474 |
| pluto | 5,755,110,956 | 38.47 | 2097-09-01 | 10.12 | 1,453,606 | 528,542 |

## Measured effects of the default (12-body minus the real 11-body model)

How: `js/drift.js` runs both models side by side on the same 300 s step grid, sampled daily, and compares only
relative (heliocentric or geocentric) quantities. Earth's orbit is measured by the osculating heliocentric elements of
the Earth-Moon barycentre (so the monthly wobble is not read as orbit change). Lagrange points: the instantaneous
circular restricted three-body geometry of the Earth-Moon pair (L1, L2 on the Earth-Moon line at the CR3BP collinear
roots for the instantaneous separation; L4, L5 at the equilateral points in the instantaneous orbit plane; the Sun
is ignored in placing them). Test orbits: massless particles in Earth's equatorial plane, circular at GEO (42,164 km)
and at 100,000 km, started identically in both models. Run: `node scenarios/noah-protocol/interloper/tools/interloper_report.mjs` (~25 s).

**Tides at closest approach** (tidal acceleration / Earth's own pull at that radius; linear 2 GM r / d^3, exact
near-side value in brackets; the Sun's tide at that moment for scale):

| Radius | Interloper | Sun (for scale) |
| --- | --- | --- |
| LEO, 400 km altitude (6,778 km) | 1.77e-7 (1.77e-7) | 5.96e-8 |
| GEO, 42,164 km | 4.27e-5 (4.29e-5) | 1.43e-5 |
| Moon's orbit, 371,543 km (measured at t_ca) | 0.0292 (0.0303) | 0.0098 |

**Earth's orbit: the big effect.** The pass gives Earth about 1.1 km/s relative to the Sun (impulse estimate
2 GM / (d v) = 1.08 km/s), mostly forward along its orbit.

- Earth-Moon barycentre semi-major axis: **+7,989,000 km (+5.34 %)**, steady after the pass (7,980,000 to
  7,996,000 km every month from 2090-07 to the end); eccentricity **0.0404** (real 0.0167, change +0.0233 to
  +0.0249 after the pass). The year lengthens by **8.1 %, from 365.26 to 394.9 days** (about 30 days).
- Earth's heliocentric position difference: 74.9 million km one year after t_ca, 311 million km on 2097-09-01
  (Earth falls behind on its slower, larger orbit).
- Earth-Sun distance: largest change +16.8 million km (2091-01-12); instantaneous insolation down by up to 19.5 %.

**The "Great Freeze" (lore, 2092): v2 produces a cooling of about 10 %.** Annual mean insolation (mean of 1/d^2
over the calendar year), Interloper model relative to real:

| Year | 2089 | 2090 | 2091 | 2092 | 2093 | 2094 | 2095 | 2096 | 2097 (to Sep) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Mean insolation change | +0.003 % | -4.41 % | -9.32 % | **-9.50 %** | -9.71 % | -9.99 % | -10.25 % | -10.40 % | -10.70 % |

The whole range of the real annual cycle is about 7 % (perihelion to aphelion). The effect is in the cooling
direction from the pass on. Averaged over a whole orbit, mean 1/d^2 is 1 / (a^2 sqrt(1 - e^2)), which for the
changed orbit gives -9.8 %; the calendar-year values scatter around that (-9.3 to -10.7 %) because Earth's new
395-day year does not fit the calendar year. Earth's climate is not modelled: this is 1/d^2 only.

**The Moon** (osculating geocentric elements; the real Moon's e swings between 0.026 and 0.077 under the Sun):

- e change: +0.0071 one year after t_ca (mean over that year +0.0155); the largest instantaneous difference,
  +0.066 (2094-12-14), is mostly the solar swing running at a different phase on a changed Earth orbit.
- a change: -6,999 km one year after t_ca (mean over that year -7,896 km, largest -15,008 km on 2094-10-10).
- i change: -0.149 deg one year after t_ca, largest -0.624 deg (2097-08-31).
- Position difference: 754,000 km one year after t_ca, 430,000 km at the end, largest 775,000 km (2093-10-26):
  the Moon is near the other side of Earth from where the real model has it.
- Phase (Sun-Moon elongation) offset, as time at the mean synodic rate: +367 h (15 days) one year after t_ca,
  +2,646 h (110 days, about 3.7 lunations) by 2097-09-01. Mostly the changed year: on the larger orbit the Sun's
  apparent motion is slower, so the lunar phases come round sooner.

**Earth-Moon Lagrange points** (position difference): L1 641,000 km, L2 881,000 km, L4/L5 754,000 km one year
after t_ca; at the end 365,000 / 502,000 / 430,000 km; largest 658,000 / 905,000 / 775,000 km. They follow the Moon.

**Rendezvous timing** (test orbits; + = Interloper model ahead):

| | One year after t_ca | 2097-09-01 |
| --- | --- | --- |
| GEO | 48 km, -14.9 s | 304 km, -97.0 s |
| 100,000 km | 171 km, -71.6 s | 1,160 km, -565 s |

(The 100,000 km orbit's difference swings by a factor of several from month to month: its period is 3.6 days, and
the monthly samples catch the along-track and radial parts at different phases.)

Month by month (first of the month, TDB; full table every month from `interloper_report.mjs`):

| Date | Earth dr (km) | EMB da (km) | Sun dist change (km) | Insolation % | Moon dr (km) | Moon de | Moon phase (h) | GEO dr (km) / dt (s) | 100,000 km dr (km) / dt (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| 2089-06-01 | 5,962 | -220 | -2,714 | 0.00 | 0 | 9e-7 | -0.00 | 0.00 / 0.00 | 0.0 / 0.0 |
| 2090-01-01 | 28,462 | -4,824 | -1,024 | 0.00 | 6 | -5e-7 | -0.02 | 0.03 / -0.01 | 0.3 / -0.1 |
| 2090-06-01 (t_ca) | 594,640 | (mid-pass) | -133,322 | 0.18 | 3,250 | 0.0065 | -0.44 | 8.7 / -2.4 | 111 / 27 |
| 2091-01-01 | 33,876,008 | 8,011,501 | 16,653,641 | -19.31 | 552,190 | -0.0045 | 203.1 | 46 / -15 | 202 / -83 |
| 2091-06-01 | 74,901,184 | 7,989,050 | 2,616,984 | -3.36 | 754,405 | 0.0072 | 366.6 | 48 / -15 | 171 / -72 |
| 2092-01-01 | 96,854,265 | 7,990,949 | 15,353,062 | -18.01 | 620,372 | 0.031 | 573.4 | 89 / -28 | 430 / -176 |
| 2092-06-01 | 145,112,773 | 7,990,720 | 5,382,942 | -6.74 | 265,718 | 0.0005 | 741.4 | 55 / -17 | 596 / -290 |
| 2093-06-01 | 206,020,048 | 7,994,971 | 8,333,496 | -10.15 | 644,260 | -0.014 | 1,101.5 | 75 / -24 | 350 / -136 |
| 2094-06-01 | 254,922,469 | 7,988,335 | 10,732,790 | -12.78 | 554,223 | 0.027 | 1,448.0 | 112 / -36 | 205 / -11 |
| 2095-06-01 | 289,981,763 | 7,985,058 | 12,083,983 | -14.21 | 437,324 | 0.012 | 1,817.6 | 160 / -52 | 230 / -108 |
| 2096-06-01 | 310,085,246 | 7,994,405 | 12,169,952 | -14.30 | 703,426 | -0.002 | 2,172.9 | 249 / -81 | 2,204 / -1,101 |
| 2097-06-01 | 314,167,742 | 7,988,193 | 11,010,815 | -13.08 | 124,973 | 0.013 | 2,523.9 | 341 / -109 | 2,705 / -1,224 |

(The osculating a of Earth's orbit on the day of the pass is meaningless: the Interloper's pull dominates for days.)

## Scan over mass and closest-approach distance

`node scenarios/noah-protocol/interloper/tools/interloper_scan.mjs` (309 s on 4 worker threads). Other parameters as the v2 default (t_ca, u
ahead of Earth, w, v_rel 47 km/s); the default itself (3 MJ, 0.1 AU) lies between the 2 and 5 MJ rows at 0.1 AU.
Kept fast by a **shorter span**: each case is fully solved (same tolerances) but run only to 2093-01-01 (the end of
2092, for the 2092 sunlight column); the "1 yr" values are read at t_ca + 366 days (2091-06-02), and the guard
covers only that span; the step stays 300 s (at 0.02 AU the Moon's encounter would be too close to the guard's
100-step limit at 600 s), samples daily; cases run in parallel. "Mean insolation, yr after t_ca" is the mean of
1/d^2 over t_ca .. t_ca + 366 d; "2092" is over calendar 2092, as in the report.

| Mass (MJ) | d_ca (AU) | Newton it. | Guard | Moon tide | Moon de (1 yr) | Moon de (mean of yr) | Moon e max (yr) | Earth da (km) | Earth da % | Earth de | Max Earth-Sun dist change (km) | Mean insolation, yr after t_ca | Mean insolation, 2092 | Moon dr after 1 yr (km) | Interloper at epoch: e, q (AU) |
| ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | 0.02 | 7 | ok | 1.19 | +0.13 | +0.12 | 0.206 | +13,627,606 | +9.11 | +0.061 | 28,752,266 | -16.9 % | -15.5 % | 430,529 | 1.190, 0.882 |
| 1 | 0.05 | 8 | ok | 0.0779 | +0.012 | +0.012 | 0.088 | +5,118,963 | +3.42 | +0.0042 | 10,857,144 | -6.63 % | -6.35 % | 675,075 | 1.164, 0.869 |
| 1 | 0.1 | 6 | ok | 0.00987 | +0.0094 | +0.0042 | 0.080 | +2,515,057 | +1.68 | -0.015 | 5,332,344 | -3.28 % | -3.29 % | 368,250 | 1.099, 0.841 |
| 1 | 0.2 | 6 | ok | 0.00124 | +0.0039 | +0.0012 | 0.077 | +1,178,256 | +0.788 | -0.0092 | 2,547,548 | -1.53 % | -1.59 % | 50,269 | 0.966, 0.789 BOUND |
| 2 | 0.02 | 18 | ok | 2.27 | +0.22 | +0.26 | 0.345 | +31,648,636 | +21.2 | +0.16 | 65,456,652 | -32.9 % | -39.4 % | 413,113 | 1.160, 0.873 |
| 2 | 0.05 | 12 | ok | 0.153 | +0.030 | +0.035 | 0.111 | +10,826,880 | +7.24 | +0.043 | 22,770,000 | -13.6 % | -12.5 % | 592,115 | 1.153, 0.865 |
| 2 | 0.1 | 7 | ok | 0.0196 | +0.0068 | +0.0095 | 0.085 | +5,174,613 | +3.46 | +0.0045 | 10,932,993 | -6.68 % | -6.42 % | 626,072 | 1.093, 0.839 |
| 2 | 0.2 | 7 | ok | 0.00249 | +0.0070 | +0.0024 | 0.077 | +2,392,097 | +1.60 | -0.014 | 5,158,638 | -3.10 % | -3.14 % | 101,031 | 0.963, 0.787 BOUND |
| *3* | *0.1* | *(default, from the report)* | ok | 0.0292 | +0.0071 | +0.0155 | | +7,989,050 | +5.34 | +0.024 | 16,809,432 | | **-9.50 %** | 754,405 | 1.088, 0.837 |
| 5 | 0.02 | 16 | ok | 4.96 | +0.54 | +0.55 | 0.647 | +146,400,582 | +97.9 | +0.49 | 257,293,795 | -56.9 % | -80.9 % | 577,239 | 1.082, 0.845 |
| 5 | 0.05 | 13 | ok | 0.358 | +0.10 | +0.12 | 0.193 | +32,523,190 | +21.7 | +0.16 | 66,790,070 | -33.4 % | -40.2 % | 725,584 | 1.119, 0.853 |
| 5 | 0.1 | 12 | ok | 0.0480 | +0.039 | +0.029 | 0.105 | +14,131,531 | +9.45 | +0.063 | 29,482,836 | -17.3 % | -16.2 % | 606,358 | 1.077, 0.833 |
| 5 | 0.2 | 8 | ok | 0.00622 | +0.013 | +0.0064 | 0.082 | +6,259,641 | +4.18 | +0.014 | 13,394,232 | -7.99 % | -7.64 % | 250,763 | 0.956, 0.784 BOUND |
| 10 | 0.02 | 31 | ok | 8.28 | (+740) | (+310) | (740) | (-1,337,665,509) | (-894) | (+1.1) | 601,023,639 | -69.8 % | -98.8 % | 89,580,507 | 0.980, 0.803 BOUND |
| 10 | 0.05 | 12 | ok | 0.638 | +0.24 | +0.25 | 0.326 | +96,554,499 | +64.5 | +0.38 | 188,462,328 | -52.3 % | -39.9 % | 640,195 | 1.068, 0.834 |
| 10 | 0.1 | 11 | ok | 0.0926 | +0.060 | +0.071 | 0.146 | +33,253,126 | +22.2 | +0.17 | 67,920,758 | -33.6 % | -40.9 % | 698,514 | 1.050, 0.822 |
| 10 | 0.2 | 8 | ok | 0.0125 | +0.011 | +0.013 | 0.089 | +13,547,942 | +9.06 | +0.062 | 28,622,780 | -16.5 % | -15.7 % | 468,151 | 0.944, 0.777 BOUND |

(The default row is from the full-span report, where "1 yr" is t_ca + 365.25 d; blank cells are not reported there.)

Notes on the scan:

- With the pass ahead of Earth, **every case raises Earth's orbit and cools it**. The orbit change scales roughly as
  mass / distance (the impulse 2 GM / (d v)): 1 MJ at 0.2 AU gives +0.79 % in a and -1.6 % in mean sunlight; 3 MJ at
  0.1 AU (default) +5.3 % and -9.5 %; 5 MJ at 0.1 AU +9.5 % and -16 %.
- The Moon's e and a respond to the tide (mass / d^3): at 0.02 AU the tide exceeds Earth's own pull on the Moon
  (tide ratio > 1 for 1 MJ and up) and the Moon's orbit is strongly reshaped (e up to 0.65 within a year at 5 MJ).
- **10 MJ at 0.02 AU (bracketed cells): Earth is thrown out of the Solar System.** The solve (31 iterations, one
  mass-continuation halving) and the guard succeed, but the bracketed "changes" are not orbit changes. Checked
  separately (same solve, state read directly): Earth's heliocentric osculating orbit goes from a = 1.007 AU,
  e = 0.016 thirty days before the pass to e = 1.14 (hyperbolic) thirty days after; Earth is 5.0 AU from the Sun a
  year after t_ca and 10.9 AU on 2093-01-01. It is not captured by the Interloper either (Earth-Interloper orbit
  hyperbolic throughout). The Moon is torn from Earth during the pass (geocentric e 1.75 at t_ca; 3.5 million km
  away 30 days later, 90 million km a year later). 0.02 AU is well inside a 10 MJ body's Hill sphere at 1 AU (about
  0.15 AU). The guard does not catch this: it checks only how close the Interloper comes to each body and whether
  the step resolves the encounter, not what the pass does to Earth and the Moon. (v1's scan found no solution at
  this point.)
- The scan keeps the conditions at t_ca (Earth-relative position and velocity), so the incoming path changes with
  mass and distance. In v2 the Interloper is on a **bound** heliocentric orbit at the epoch in every 0.2 AU case and
  at 10 MJ / 0.02 AU, unlike the default's "falls from outside" design (default: e = 1.088 at the epoch).

## What the lore says (Ex Uno, public)

- **The Interloper's Intervention, 2090.** The default's closest approach to Earth is 2090-06-01.
- **The Great Freeze, 2092.** v2 fits it through Earth's orbit: Earth ends up farther from the Sun on average and
  receives about 9.5 % less sunlight in 2092 (-9.3 % to -10.7 % in every year from 2091 on). Whether that is enough
  for a "freeze" is a climate question this model does not answer.
- **Earth destroyed, 10 August 2097.** Nothing in the physics destroys Earth: the Interloper is 24 AU from the Sun
  on 2097-09-01 and leaves on an unbound orbit. The Interloper's role in 2097 is not stated publicly.
- **Utu (the new star) is NOT in the physics.** Default: no mass, nothing added. Whether Utu has mass, where it is,
  and whether it is the cause of anything is an open question for the story owner.

## Open questions for the story owner

1. Mass: 3 Jupiter masses is still a placeholder. 1 to 10 MJ all give visible effects (scan); the sunlight change
   scales roughly with mass / distance.
2. Path and date: closest approach 2090-06-01 at 0.1 AU ahead of Earth, 47 km/s, from high ecliptic north. Any other.
3. The size of the cooling: v2 lengthens Earth's year by about 30 days and lowers mean sunlight by about 10 %. Is that
   the intended Great Freeze? A smaller or larger change is a matter of mass and distance (scan).
4. Is the Interloper captured? In the default it is not (e = 1.088, leaves the Solar System). A bound Interloper is
   possible (scan) but changes the incoming path.
5. Its role in Earth's destruction on 10 August 2097, if any; nothing physical happens to Earth in this model then.
6. Utu: mass or not, position, role.

## Limits

Point-mass Newtonian gravity, as the rest of the model (no relativity, no tides or shapes; the Interloper is a point
mass; mars..pluto are system barycentres). Earth's climate is not modelled: insolation here is 1/d^2 only.
