#!/usr/bin/env node
// Full report of the default FICTION Interloper scenario: solve, guard, measured effects, month-by-month drift.
//
//   node scenarios/noah-protocol/interloper/tools/interloper_report.mjs            report (about 30 s on the cloud test machine)
//   node scenarios/noah-protocol/interloper/tools/interloper_report.mjs --halving  also: solve from scratch at h and h/2, and the drift at h/2,
//                                                     to show the answers do not depend on the step (about 2 min)
//   node scenarios/noah-protocol/interloper/tools/interloper_report.mjs --warm     print the solved epoch state for interloper.js's warm start
//   node scenarios/noah-protocol/interloper/tools/interloper_report.mjs --json F   also write the summary as JSON to file F
import { writeFileSync } from 'node:fs';
import { DEFAULT_INTERLOPER, FICTION_LABEL, interloperConditions, interloperSystem, solveInterloper, SOLVE_H } from '../js/interloper.js';
import { measureDrift } from '../js/drift.js';
import { realSystem } from '../../../../solar/js/system.js';
import { AU, DAY, tToDate } from '../../../../solar/js/constants.js';

const args = process.argv.slice(2);
const want = f => args.includes(f);
const km = m => (m / 1e3).toLocaleString('en-GB', { maximumFractionDigits: 0 });
const g = (x, d = 3) => Number(x).toPrecision(d);
const date = t => tToDate(t).slice(0, 10);
const line = () => console.log('-'.repeat(100));

console.log('='.repeat(100));
console.log(FICTION_LABEL);
console.log('='.repeat(100));

const p = DEFAULT_INTERLOPER;
const c = interloperConditions(p);
console.log(`Default: ${p.mass_jupiters} Jupiter masses (GM ${g(c.gm, 6)} m^3/s^2), radius ${p.radius_km} km`);
console.log(`t_ca ${p.t_ca_date} (JD ${p.t_ca_jd_tdb}, t = ${c.tCa} s), d_ca ${p.d_ca_au} AU = ${km(c.dCa)} km, v_rel ${p.v_rel_kms} km/s`);
console.log(`u (normalised, perpendicular to w) = [${c.u.map(v => v.toFixed(9)).join(', ')}]`);
console.log(`w (normalised)                     = [${c.w.map(v => v.toFixed(9)).join(', ')}]   u.w = ${g(c.u[0] * c.w[0] + c.u[1] * c.w[1] + c.u[2] * c.w[2], 2)}`);

const t0 = Date.now();
const sys = interloperSystem(p, { frame: 'ecliptic', checkHalving: true });
const sv = sys.solve;
line();
console.log(`Solve: start ${sv.start}, ${sv.iterations} Newton iterations, ${sv.evaluations} integrations to t_ca (${sv.jacobians} Jacobians), h = ${sv.h} s ${sv.scheme}, Jacobian at ${sv.hJacobian} s, ${sv.wallMs} ms`);
console.log(`Residual at t_ca: |dr| = ${g(sv.residualPos)} m, |dv| = ${g(sv.residualVel)} m/s  (contract: < 1 m, < 1e-6 m/s)`);
console.log(`Same residual re-measured on the guard's run of the returned system: ${g(sv.guardRunResidualPos)} m, ${g(sv.guardRunResidualVel)} m/s`);
const hv = sv.halving;
console.log(`Step halving of the solved state: residual at h, h/2, h/4 = ${hv.residualPos.map(v => g(v)).join(', ')} m; ${hv.residualVel.map(v => g(v)).join(', ')} m/s`);
console.log(`  change h -> h/2: ${g(hv.changePos[0])} m, ${g(hv.changeVel[0])} m/s; h/2 -> h/4: ${g(hv.changePos[1])} m, ${g(hv.changeVel[1])} m/s`);
const iS = sys.ids.indexOf('sun'), iI = sys.ids.length - 1;
console.log('Solved epoch state (2089-01-01 TDB), ecliptic J2000, relative to the Sun:');
console.log(`  r = [${sv.epochStateHelio.slice(0, 3).map(v => (v / 1e3).toFixed(3)).join(', ')}] km  (${g(Math.hypot(...sv.epochStateHelio.slice(0, 3)) / AU, 6)} AU)`);
console.log(`  v = [${sv.epochStateHelio.slice(3).map(v => (v / 1e3).toFixed(9)).join(', ')}] km/s`);
console.log(`  in the returned 12-body barycentric state: r = [${[0, 1, 2].map(k => (sys.state[6 * iI + k] / 1e3).toFixed(3)).join(', ')}] km, v = [${[3, 4, 5].map(k => (sys.state[6 * iI + k] / 1e3).toFixed(9)).join(', ')}] km/s`);
if (want('--warm')) console.log(`WARM START (paste into interloper.js): [${sv.epochStateHelio.map(v => String(v)).join(', ')}]`);

line();
console.log(`Guard over ${date(0)} .. ${date(sys.guard.t1)} at h = ${sys.guard.h} s: ${sys.guard.ok ? 'OK' : 'FAILED'}`);
console.log('body        min distance (km)      (AU)     date        v_rel km/s   limit (km)   min tau/h');
for (const b of sys.guard.bodies) {
  console.log(`${b.id.padEnd(10)} ${km(b.minDist).padStart(18)} ${g(b.minDist / AU, 4).padStart(10)}  ${date(b.tMin)}  ${(b.vAtMin / 1e3).toFixed(2).padStart(9)}  ${km(b.limit).padStart(12)}  ${b.minTauOverH.toFixed(0).padStart(9)}`);
}

const dr = measureDrift({ params: p, sys12: sys });
line();
console.log('Interloper heliocentric osculating orbit (two-body Sun + Interloper):');
for (const o of dr.interloperOrbit) console.log(`  ${date(o.t)}: r ${g(o.rSun / AU, 4)} AU, e ${g(o.e, 5)}, q ${g(o.q / AU, 4)} AU, i ${o.iDeg.toFixed(2)} deg, v_inf ${g(o.vInf / 1e3, 4)} km/s, ${o.bound ? 'BOUND' : 'unbound'}`);
line();
console.log(`At closest approach ${date(dr.ca.t)}: Interloper-Earth ${km(dr.ca.dInterloperEarth)} km, Moon-Earth ${km(dr.ca.dMoonEarth)} km, Sun-Earth ${g(dr.ca.dSunEarth / AU, 6)} AU`);
console.log('Tidal acceleration / Earth\'s own pull at that radius      Interloper linear (near side)     Sun linear (for scale)');
for (const t of dr.ca.tides) console.log(`  ${t.name.padEnd(32)} r = ${km(t.r).padStart(9)} km   ${g(t.interloper.linear)} (${g(t.interloper.nearSide)})         ${g(t.sun.linear)}`);

const S = dr.summary;
line();
console.log('Headline effects (12-body with Interloper minus real 11-body model):');
console.log(`  Earth heliocentric position difference: ${km(S.earth.drAtCaPlus1yr)} km one year after t_ca, ${km(S.earth.drAtEnd)} km at ${date(dr.t1)}`);
console.log(`  Earth-Moon barycentre osculating a: ${km(S.earth.embDaAtCaPlus1yr)} km one year after t_ca (${g(100 * S.earth.embDaAtCaPlus1yr / S.earth.embA11AtCaPlus1yr)} %), mean after t_ca ${km(S.earth.embDaMeanAfterCa)} km; e change ${g(S.earth.embDeAtCaPlus1yr)}`);
console.log(`  Earth-Sun distance: largest change ${km(S.sun.maxAbsDistChange.value)} km (${date(S.sun.maxAbsDistChange.t)}); largest instantaneous insolation change ${g(100 * S.sun.maxAbsInsolation.value)} %`);
console.log('  Annual mean insolation (mean of 1/d^2 over the calendar year), Interloper model / real - 1:');
for (const y of S.sun.perYear) console.log(`    ${y.year}: ${(100 * y.meanInsolationRatioMinus1).toFixed(3).padStart(8)} %   (largest instantaneous ${(100 * y.maxAbsInsolation).toFixed(2)} %, largest distance change ${km(y.maxAbsDistM)} km)`);
console.log(`  Moon: e change ${g(S.moon.deAtCaPlus1yr)} one year after t_ca (mean over that year ${g(S.moon.deMeanYearAfterCa)}, largest ${g(S.moon.maxAbsDe.value)} on ${date(S.moon.maxAbsDe.t)}; real e ranges ${g(S.moon.e11Range[0])}..${g(S.moon.e11Range[1])})`);
console.log(`        a change ${km(S.moon.daAtCaPlus1yr)} km one year after t_ca (mean over that year ${km(S.moon.daMeanYearAfterCa)} km, largest ${km(S.moon.maxAbsDa.value)} km)`);
console.log(`        i change ${g(S.moon.diAtCaPlus1yr * 180 / Math.PI)} deg one year after t_ca, largest ${g(S.moon.maxAbsDi.value * 180 / Math.PI)} deg`);
console.log(`        geocentric position difference ${km(S.moon.drAtCaPlus1yr)} km one year after t_ca, ${km(S.moon.drAtEnd)} km at the end, largest ${km(S.moon.maxDr.value)} km`);
console.log(`        phase (elongation) offset ${g(S.moon.phaseDtHoursAtCaPlus1yr)} h one year after t_ca, ${g(S.moon.phaseDtHoursAtEnd)} h at the end`);
for (const [q, v] of Object.entries(S.lagrange)) console.log(`  Earth-Moon ${q}: position difference ${km(v.atCaPlus1yr)} km one year after t_ca, ${km(v.atEnd)} km at the end, largest ${km(v.max)} km`);
for (const pp of S.particles) console.log(`  ${pp.name}: ${km(pp.drAtCaPlus1yr)} km and ${g(pp.dtSecAtCaPlus1yr)} s along-track one year after t_ca; ${km(pp.drAtEnd)} km and ${g(pp.dtSecAtEnd)} s at the end`);

line();
console.log('Month by month (first of the month, TDB). dr: position difference; dt: timing offset (+ = Interloper model ahead)');
console.log('date        Earth dr km   EMB da km  Sun dist km  insol %  Moon dr km  Moon de    phase h   L1 km      L4 km      GEO dr km  GEO dt s   HEO dr km  HEO dt s');
for (const m of dr.monthly) {
  const [geo, heo] = m.particles;
  console.log([m.date, km(m.earthDrKm * 1e3).padStart(12), km(m.embDaKm * 1e3).padStart(11), km(m.sunDistChangeKm * 1e3).padStart(11),
    m.insolationPct.toFixed(2).padStart(8), km(m.moonDrKm * 1e3).padStart(10), m.moonDe.toExponential(2).padStart(10), m.moonPhaseDtHours.toFixed(2).padStart(8),
    km(m.L1Km * 1e3).padStart(10), km(m.L4Km * 1e3).padStart(10), (geo.drKm).toFixed(2).padStart(10), geo.dtSec.toFixed(2).padStart(9),
    (heo.drKm).toFixed(1).padStart(10), heo.dtSec.toFixed(1).padStart(9)].join(' '));
}

let halvingOut = null;
if (want('--halving')) {
  line();
  console.log('Step halving: solve from scratch (no warm start) at h and at h/2, compare the epoch states; drift at h/2.');
  const base = realSystem({ frame: 'ecliptic' });
  const a = solveInterloper(base, p, { h: SOLVE_H, warmStart: false });
  const b = solveInterloper(base, p, { h: SOLVE_H / 2, warmStart: false });
  const dx = Math.hypot(...[0, 1, 2].map(k => a.x[k] - b.x[k])), dv = Math.hypot(...[3, 4, 5].map(k => a.x[k] - b.x[k]));
  console.log(`  h = ${SOLVE_H}: ${a.stats.iterations} iterations, ${a.stats.evaluations} integrations, residual ${g(a.stats.residualPos)} m / ${g(a.stats.residualVel)} m/s, ${a.stats.wallMs} ms`);
  console.log(`  h = ${SOLVE_H / 2}: ${b.stats.iterations} iterations, residual ${g(b.stats.residualPos)} m / ${g(b.stats.residualVel)} m/s`);
  console.log(`  epoch state difference: ${g(dx)} m, ${g(dv)} m/s`);
  const sys2 = interloperSystem(p, { frame: 'ecliptic', h: SOLVE_H / 2 });
  const d2 = measureDrift({ params: p, sys12: sys2, h: SOLVE_H / 2 });
  const S2 = d2.summary;
  const rows = [
    ['EMB da one year after t_ca (m)', S.earth.embDaAtCaPlus1yr, S2.earth.embDaAtCaPlus1yr],
    ['Earth dr at end (m)', S.earth.drAtEnd, S2.earth.drAtEnd],
    ['Moon de one year after t_ca', S.moon.deAtCaPlus1yr, S2.moon.deAtCaPlus1yr],
    ['Moon dr one year after t_ca (m)', S.moon.drAtCaPlus1yr, S2.moon.drAtCaPlus1yr],
    ['Moon dr at end (m)', S.moon.drAtEnd, S2.moon.drAtEnd],
    ['GEO dr at end (m)', S.particles[0].drAtEnd, S2.particles[0].drAtEnd],
    ['HEO dr at end (m)', S.particles[1].drAtEnd, S2.particles[1].drAtEnd],
    ['2092 mean insolation change', S.sun.perYear[3].meanInsolationRatioMinus1, S2.sun.perYear[3].meanInsolationRatioMinus1],
  ];
  for (const [n, x, y] of rows) console.log(`  ${n.padEnd(36)} h: ${g(x, 10).padStart(18)}   h/2: ${g(y, 10).padStart(18)}   diff ${g(y - x, 3)}`);
  halvingOut = { dx, dv, rows };
}

if (args.includes('--json')) {
  const f = args[args.indexOf('--json') + 1];
  writeFileSync(f, JSON.stringify({ label: FICTION_LABEL, solve: sv, guard: { ...sys.guard, breakState: undefined }, ca: dr.ca, summary: S, interloperOrbit: dr.interloperOrbit, monthly: dr.monthly, halving: halvingOut }, null, 1));
}
line();
console.log(`${FICTION_LABEL}\nTotal ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
