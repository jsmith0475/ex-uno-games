// Unit tests of the FICTION Interloper (scenarios/noah-protocol/interloper/js/interloper.js, scenarios/noah-protocol/interloper/js/drift.js).
// Run from the repository root: node --test 'solar/tests/unit/*.test.js'   (about a minute: one cold shooting solve)
//
// Every bound below is stated with its reasoning. None was widened to make a test pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NBody } from '../../../../../engine/js/core/nbody/integrator.js';
import {
  DEFAULT_INTERLOPER, FICTION_LABEL, interloperSystem, interloperGuard, solveInterloper, interloperConditions,
  TOL_POS, TOL_VEL, SOLVE_H, GUARD_STEPS,
} from '../../js/interloper.js';
import { collinearGammas, osculating, tidalRatio, measureDrift } from '../../js/drift.js';
import { realSystem } from '../../../../../solar/js/system.js';
import { DAY, dateToT } from '../../../../../solar/js/constants.js';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const JSON_PATH = here('../../data/interloper_default.json');
const AU_M = 149597870700;

// one solved default system (warm start + guard over the whole span), shared by several tests
const SYS = interloperSystem(DEFAULT_INTERLOPER, { frame: 'ecliptic', checkHalving: true });
const iE = SYS.ids.indexOf('earth'), iI = SYS.ids.length - 1;

/** Conditions computed here, independently of interloperConditions: normalise w, make u perpendicular, normalise. */
function conditionsHere(p) {
  const n = v => Math.hypot(...v);
  const w = p.rel_vel_dir_w.map(x => x / n(p.rel_vel_dir_w));
  const uw = p.miss_dir_u[0] * w[0] + p.miss_dir_u[1] * w[1] + p.miss_dir_u[2] * w[2];
  const u0 = p.miss_dir_u.map((x, k) => x - uw * w[k]);
  const u = u0.map(x => x / n(u0));
  return { r: u.map(x => x * p.d_ca_au * p.au_km * 1e3), v: w.map(x => x * p.v_rel_kms * 1e3), tCa: (p.t_ca_jd_tdb - 2484052.5) * 86400 };
}

function relAt(sys, t, h, scheme) {
  const nb = new NBody(sys.gms, sys.state, 0);
  nb.advance(t, h, scheme);
  const s = nb.state;
  return {
    r: [0, 1, 2].map(k => s[6 * iI + k] - s[6 * iE + k]),
    v: [3, 4, 5].map(k => s[6 * iI + k] - s[6 * iE + k]),
  };
}

test('DEFAULT_INTERLOPER matches scenarios/noah-protocol/interloper/data/interloper_default.json exactly (the JSON is the source of truth)', () => {
  const json = JSON.parse(readFileSync(JSON_PATH, 'utf8'));
  assert.deepStrictEqual({ ...DEFAULT_INTERLOPER, miss_dir_u: [...DEFAULT_INTERLOPER.miss_dir_u], rel_vel_dir_w: [...DEFAULT_INTERLOPER.rel_vel_dir_w] }, json);
  assert.ok(Object.isFrozen(DEFAULT_INTERLOPER) && Object.isFrozen(DEFAULT_INTERLOPER.miss_dir_u));
});

test('fiction labels are present on the data, the module, the system, the drift report, the tools and the doc', () => {
  assert.equal(DEFAULT_INTERLOPER.fiction, true);
  assert.match(DEFAULT_INTERLOPER.note, /^FICTION\./);
  assert.match(FICTION_LABEL, /^FICTION/);
  assert.equal(SYS.fiction, true);
  assert.equal(SYS.label, FICTION_LABEL);
  for (const f of ['../../js/interloper.js', '../../js/drift.js', '../../tools/interloper_scan.mjs', '../../tools/interloper_report.mjs']) {
    assert.match(readFileSync(here(f), 'utf8'), /FICTION/, f);
  }
  const doc = readFileSync(here('../../docs/INTERLOPER.md'), 'utf8');
  assert.match(doc.split('\n').slice(0, 5).join('\n'), /FICTION/, 'INTERLOPER.md must open with a FICTION banner');
});

test('system shape: 12 bodies, interloper last with parent sun, GM = mass x GM_Jupiter, barycentre at rest at origin', () => {
  assert.equal(SYS.ids.length, 12);
  assert.equal(SYS.ids[11], 'interloper');
  assert.equal(SYS.parents[11], SYS.ids.indexOf('sun'));
  assert.equal(SYS.gms[11], DEFAULT_INTERLOPER.mass_jupiters * DEFAULT_INTERLOPER.gm_jupiter_km3s2 * 1e9);
  const { r, v } = new NBody(SYS.gms, SYS.state).barycentre();
  // barycentre of positions up to ~1e12 m: round-off of the mass-weighted sum is ~1e-4 m; 1e-2 m and 1e-8 m/s leave
  // a 100x margin and would still catch a shift done before adding the Interloper (that leaves (m_I / M) r_I and
  // (m_I / M) v_I: for v2, 3 Jupiter masses at 7.11 AU and 18.5 km/s from the Sun, ~3.0e9 m and ~53 m/s).
  assert.ok(Math.hypot(...r) < 1e-2 && Math.hypot(...v) < 1e-8, `barycentre ${r} ${v}`);
  // the other 11 bodies keep their Horizons relative states: Earth relative to the Sun as realSystem has it
  const real = realSystem({ frame: 'ecliptic' }), iS = 0;
  for (let k = 0; k < 6; k++) {
    const a = SYS.state[6 * iE + k] - SYS.state[6 * iS + k], b = real.state[6 * iE + k] - real.state[6 * iS + k];
    // a relative coordinate of ~1.5e11 m built from two shifted coordinates: a few ulp (3e-5 m) of round-off
    assert.ok(Math.abs(a - b) < (k < 3 ? 1e-3 : 1e-9), `earth-sun component ${k}: ${a - b}`);
  }
});

test('conditions are met to the contract tolerance, re-measured independently of the solver', () => {
  const c = conditionsHere(DEFAULT_INTERLOPER);
  // (1) the engine default integrator at the solve step, own normalisation of u and w
  // (2) a different scheme (yoshida8) at a different step (150 s): a re-measurement that does not share the solver's
  //     step grid. Its integration differs from the solve's by ~1e-5 m (step halving below), far inside 1 m.
  for (const [h, scheme] of [[SOLVE_H, 'yoshida6'], [150, 'yoshida8']]) {
    const rel = relAt(SYS, c.tCa, h, scheme);
    const dr = Math.hypot(...rel.r.map((x, k) => x - c.r[k])), dv = Math.hypot(...rel.v.map((x, k) => x - c.v[k]));
    assert.ok(dr < TOL_POS, `${scheme} h=${h}: |dr| = ${dr} m`);
    assert.ok(dv < TOL_VEL, `${scheme} h=${h}: |dv| = ${dv} m/s`);
  }
  assert.ok(SYS.solve.residualPos < TOL_POS && SYS.solve.residualVel < TOL_VEL);
  assert.equal(TOL_POS, 1); assert.equal(TOL_VEL, 1e-6);   // the contract's numbers
});

test('game frame: same solution, (x, y, z) -> (x, z, -y), conditions hold with the directions mapped too', () => {
  const g = interloperSystem(DEFAULT_INTERLOPER, { frame: 'game', guard: false });
  assert.equal(g.frame, 'game');
  for (let i = 0; i < 12; i++) {
    const o = 6 * i;
    for (const q of [0, 3]) {
      assert.equal(g.state[o + q], SYS.state[o + q]);
      assert.equal(g.state[o + q + 1], SYS.state[o + q + 2]);
      assert.equal(g.state[o + q + 2], -SYS.state[o + q + 1]);
    }
  }
});

test('closest approach: t_ca is a minimum of the Earth-Interloper distance, and the distance there is d_ca', () => {
  const c = conditionsHere(DEFAULT_INTERLOPER);
  const dAt = t => Math.hypot(...relAt(SYS, t, SOLVE_H, 'yoshida6').r);
  const d0 = dAt(c.tCa);
  assert.ok(Math.abs(d0 - DEFAULT_INTERLOPER.d_ca_au * AU_M) < TOL_POS, `d(t_ca) - d_ca = ${d0 - 0.1 * AU_M} m`);
  // Near a minimum d(t) ~ d0 + v^2 dt^2 / (2 d0): +1 h gives ~950 km, +1 d ~550,000 km (measured for v2: 948 km and
  // 536,000 km). Require both sides larger.
  for (const dt of [3600, DAY]) {
    const before = dAt(c.tCa - dt), after = dAt(c.tCa + dt);
    assert.ok(before > d0 && after > d0, `dt ${dt}: ${before - d0}, ${after - d0}`);
    // and symmetric to second order: |d(+dt) - d(-dt)| is the residual slope (<1e-6 m/s) x 2 dt plus the third
    // order term ~ d0 (dt/tau)^3 with tau = d0 / v ~ 3.2e5 s: 1 h gives ~2.2e4 m, 1 d ~3.0e8 m. Bound at 2x that
    // estimate. (A generous scale: d0 (dt/tau)^3 overstates the real third-order term, which comes only from the
    // curvature of the relative path; measured for v2: 92 m at 1 h, 1.2e6 m at 1 d.)
    const tau = d0 / (DEFAULT_INTERLOPER.v_rel_kms * 1e3), third = d0 * (dt / tau) ** 3;
    assert.ok(Math.abs(after - before) < 2 * third + 2 * dt * TOL_VEL, `asymmetry ${after - before} m vs ${third}`);
  }
  // the guard's step-sampled minimum over the whole span is at t_ca (to within one step)
  const e = SYS.guard.bodies.find(b => b.id === 'earth');
  assert.ok(Math.abs(e.tMin - c.tCa) <= SOLVE_H, `guard minimum at ${e.tMin}, t_ca ${c.tCa}`);
});

test('step halving: the solved state meets the conditions at h/2 and h/4; the residual moves far less than 1 m', () => {
  const hv = SYS.solve.halving;
  assert.deepEqual(hv.steps, [SOLVE_H, SOLVE_H / 2, SOLVE_H / 4]);
  // Bound: one thousandth of the contract tolerance. A sixth-order method's change h -> h/2 is ~ (1 - 2^-6) of its
  // error at h, so this says the h = 300 s answer's integration error is < 1e-3 m (measured for v2: 7.6e-6 m,
  // 7.3e-12 m/s; position changes this small are at the round-off floor of 1e12 m coordinates).
  assert.ok(hv.changePos[0] < 1e-3 * TOL_POS, `h -> h/2: ${hv.changePos[0]} m`);
  assert.ok(hv.changeVel[0] < 1e-3 * TOL_VEL, `h -> h/2: ${hv.changeVel[0]} m/s`);
  assert.ok(hv.changePos[1] < 1e-3 * TOL_POS && hv.changeVel[1] < 1e-3 * TOL_VEL);
  for (let j = 0; j < 3; j++) assert.ok(hv.residualPos[j] < TOL_POS && hv.residualVel[j] < TOL_VEL);
});

test('cold solve (no warm start) converges by Newton from the integrate-back guess to the same state', () => {
  const base = realSystem({ frame: 'ecliptic' });
  const cold = solveInterloper(base, DEFAULT_INTERLOPER, { warmStart: false });
  assert.equal(cold.stats.start, 'guess');
  assert.ok(cold.stats.iterations >= 2, 'a guess this far off needs Newton steps');
  assert.ok(cold.stats.residualPos < TOL_POS && cold.stats.residualVel < TOL_VEL);
  // Both states meet the conditions to ~1e-3 m. The map from epoch state to t_ca state has no small singular values
  // in position (a 1.4-year, nearly free flight: |d r(t_ca) / d r0| ~ 1) and ~4e7 s in velocity, so the two epoch
  // states can differ by about 1e-3 m and 1e-3 / 4e7 m/s. Bounds: 1 m and 1e-6 m/s (the contract's, 1000x margin).
  const w = SYS.solve.epochStateHelio;
  const dx = Math.hypot(...[0, 1, 2].map(k => cold.xSun[k] - w[k])), dv = Math.hypot(...[3, 4, 5].map(k => cold.xSun[k] - w[k]));
  assert.ok(dx < 1 && dv < 1e-6, `cold vs warm: ${dx} m, ${dv} m/s`);
});

test('guard: the default passes over the whole span and reports every body', () => {
  const g = SYS.guard;
  assert.equal(g.ok, true);
  assert.equal(g.t1, (2487217.5 - 2484052.5) * DAY);
  assert.deepEqual(g.bodies.map(b => b.id), SYS.ids.slice(0, 11));
  for (const b of g.bodies) {
    assert.ok(Number.isFinite(b.minDist) && b.minDist > b.limit, b.id);
    assert.ok(b.minTauOverH >= GUARD_STEPS, b.id);
  }
});

test('guard: fails loudly when the step does not resolve the encounter', () => {
  // At the default pass tau = d / v = 1.5e10 / 4.7e4 = 3.2e5 s. With h = 6000 s that is ~53 steps (< 100).
  const tCa = interloperConditions().tCa;
  assert.throws(() => interloperGuard(SYS, { h: 6000, t1: tCa + 10 * DAY }), err => {
    assert.match(err.message, /INTERLOPER GUARD FAILED/);
    assert.match(err.message, /earth: encounter time scale/);
    assert.equal(err.guard.ok, false);
    return true;
  });
  const rep = interloperGuard(SYS, { h: 6000, t1: tCa + 10 * DAY, throwOnFail: false });
  assert.equal(rep.ok, false);
});

test('guard: fails loudly inside 20 x (R_earth + R_interloper)', () => {
  // A synthetic state: the Interloper 1,000,000 km from Earth (limit 20 x (6,378 + 71,492) km = 1,557,400 km),
  // receding at 10 km/s. One day is enough. (The pair then falls together: 3 Jupiter masses at 1e6 km pull Earth at
  // 0.38 m/s^2, so the reported minimum is smaller than 1e6 km; the test only asks that the guard fires on Earth.)
  const st = Float64Array.from(SYS.state);
  st[6 * iI] = st[6 * iE] + 1e9; st[6 * iI + 1] = st[6 * iE + 1]; st[6 * iI + 2] = st[6 * iE + 2];
  st[6 * iI + 3] = st[6 * iE + 3] + 1e4; st[6 * iI + 4] = st[6 * iE + 4]; st[6 * iI + 5] = st[6 * iE + 5];
  const sys = { ...SYS, state: st };
  assert.throws(() => interloperGuard(sys, { t1: DAY }), /earth: minimum distance \d+ km < limit 1557403 km/);
});

test('drift helpers: Earth-Moon collinear points, osculating elements, tidal ratio', () => {
  // CR3BP for mu = 0.012150585 (Earth-Moon): gamma_1 = 0.1509342, gamma_2 = 0.1678331 (Szebehely 1967 / standard
  // tables). Our mu (DE440 GMs) is 0.0121505856; 1e-6 covers the last-digit difference in mu.
  const gm = collinearGammas(4902.800118 / (398600.435507 + 4902.800118));
  assert.ok(Math.abs(gm.g1 - 0.1509342) < 1e-6 && Math.abs(gm.g2 - 0.1678331) < 1e-6, JSON.stringify(gm));
  const mu = 3.986e14, r = 7e6, v = Math.sqrt(mu / r);
  const o = osculating([r, 0, 0], [0, v * Math.cos(0.5), v * Math.sin(0.5)], mu);
  assert.ok(Math.abs(o.a - r) < 1e-6 * r && o.e < 1e-12 && Math.abs(o.i - 0.5) < 1e-12);
  // design intent in the JSON (v2, 3 Jupiter masses): Moon-orbit tide about 3 % of Earth's pull, low Earth orbit
  // about 2e-7, at d_ca = 0.1 AU. Linear tide 2 GM_I r / d^3 over GM_E / r^2: at the mean lunar distance 384,400 km,
  // 0.0324 (0.0292 at the 371,543 km the Moon actually has at t_ca); at 400 km altitude 1.77e-7. Bounds: "about 3 %"
  // as 3 % +/- 10 %, "about 2e-7" as 2e-7 +/- 1/6 (the same relative widths as the v1 test's 0.045..0.055 and
  // 2.5e-7..3.5e-7 checks).
  const gmI = DEFAULT_INTERLOPER.mass_jupiters * DEFAULT_INTERLOPER.gm_jupiter_km3s2 * 1e9, d = DEFAULT_INTERLOPER.d_ca_au * AU_M;
  assert.equal(DEFAULT_INTERLOPER.mass_jupiters, 3);
  const moon = tidalRatio(gmI, d, 384400e3, 398600.435507e9).linear, leo = tidalRatio(gmI, d, 6778.137e3, 398600.435507e9).linear;
  assert.ok(moon > 0.027 && moon < 0.033, `moon ${moon}`);
  assert.ok(leo > 2e-7 * 5 / 6 && leo < 2e-7 * 7 / 6, `leo ${leo}`);
});

test('drift: in the first 60 days (Interloper beyond 6 AU) the two models barely differ', () => {
  const r = measureDrift({ sys12: SYS, t1: 60 * DAY });
  assert.equal(r.fiction, true);
  // v2 starts 7.11 AU from the Sun at 18.5 km/s and comes in to 6.49 AU from the Sun and 6.26 AU from Earth by day
  // 60 (checked here). Bound from its tidal pull on the Earth-Sun pair at >= 6 AU: a <= 2 GM_I (1 AU) / (6 AU)^3
  // = 2 * 3.80e17 * 1.5e11 / (9e11)^3 = 1.6e-7 m/s^2; displacement <= a t^2 / 2 = 2,100 km after 60 days
  // (measured: 790 km).
  assert.ok(Math.min(...r.series.interloperEarth) > 6 * AU_M && Math.min(...r.series.interloperSun) > 6 * AU_M);
  const a = 2 * SYS.gms[iI] * AU_M / (6 * AU_M) ** 3, bound = 0.5 * a * (60 * DAY) ** 2;
  const last = r.series.earthDr.length - 1;
  assert.ok(r.series.earthDr[last] < bound, `Earth ${r.series.earthDr[last]} m vs ${bound} m`);
  // The Moon's geocentric orbit feels only the differential tide across 384,400 km: 1.6e-7 * 3.844e8 / 1.5e11 =
  // 4.0e-10 m/s^2, i.e. < 5.4 km after 60 days (measured: 0.5 km).
  assert.ok(r.series.moonDr[last] < bound * 3.844e8 / AU_M, `Moon ${r.series.moonDr[last]} m`);
});

test('v2 design intent: the pass AHEAD of Earth raises its orbit and cools it (lore: Great Freeze, 2092)', () => {
  // Run to the end of 2092 only (the years the claim needs). Measured for v2 (docs/INTERLOPER.md): Earth-Moon
  // barycentre a +5.34 % and e 0.0404 (real 0.0167) one year after t_ca; mean insolation -9.32 % in 2091 and -9.50 %
  // in 2092. Bounds are the JSON's own words: "semi-major axis about +5%" as +4..+6 %, "eccentricity about 0.04" as
  // 0.03..0.05, "mean sunlight drops about 9-11% from 2091 on" as -11..-9 % for 2091 and 2092. The sign is the point:
  // v1 (behind Earth) gave a -6.3 % and +15 % sunlight in 2092, which every bound here rejects.
  const r = measureDrift({ sys12: SYS, t1: dateToT('2093-01-01') });
  const S = r.series, kYr = Math.round((r.tCa + 365.25 * DAY) / r.sampleDt);
  const da = S.embA12[kYr] / S.embA11[kYr] - 1;
  assert.ok(da > 0.04 && da < 0.06, `EMB a change ${da}`);
  assert.ok(S.embE12[kYr] > 0.03 && S.embE12[kYr] < 0.05, `EMB e ${S.embE12[kYr]}`);
  for (const y of [2091, 2092]) {
    const m = r.summary.sun.perYear.find(p => p.year === y).meanInsolationRatioMinus1;
    assert.ok(m > -0.11 && m < -0.09, `${y} mean insolation change ${m}`);
  }
});
