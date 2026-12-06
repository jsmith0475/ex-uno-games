#!/usr/bin/env node
// Scan of the FICTION Interloper over mass and closest-approach distance, other parameters as in the default
// (v2: t_ca 2090-06-01, miss direction u (the Interloper passes AHEAD of Earth), relative-velocity direction w,
// v_rel 47 km/s; all taken from DEFAULT_INTERLOPER, so the scan follows the default's geometry).
//
//   node scenarios/noah-protocol/interloper/tools/interloper_scan.mjs [--json FILE] [--workers N]
//
// How it is kept fast (stated in docs/INTERLOPER.md):
//   * Shorter span: each case is solved (full 12-body shooting, same tolerances as the game's) and then run only to
//     2093-01-01 (the end of 2092, for the 2092 sunlight column), not to 2097-09-01. The "1 yr" values are read at
//     t_ca + 366 d (2091-06-02). The guard covers that same shorter span.
//   * Same step as the game (h = 300 s; at 0.02 AU the encounter time scale is only ~200 steps of 600 s for the
//     Moon, too close to the guard's 100-step limit to coarsen safely), and daily samples.
//   * Cases run in parallel worker threads (default: number of CPUs, at most 8).
//   * The no-Interloper reference is recomputed inside each case (cheap next to the solve; keeps the workers
//     independent).
// Headline measures, all "Interloper model minus real model":
//   Moon de      Moon's osculating geocentric e, one year after t_ca, and the mean over that year
//   Earth da     osculating heliocentric a of the Earth-Moon barycentre one year after t_ca
//   Sun dist     largest |change| of the Earth-Sun distance in the year after t_ca; mean insolation change over
//                that year (mean of 1/d^2)
//   2092 insol   mean insolation change over calendar 2092 (mean of 1/d^2 over the year, as drift.js perYear; the
//                lore's Great Freeze year)
//   Moon dr      Moon's geocentric position difference one year after t_ca
//   Earth de     change of the Earth-Moon barycentre's heliocentric e one year after t_ca
//   I: e, q      the Interloper's own heliocentric osculating orbit at the epoch. The scan keeps the CONDITIONS AT
//                t_ca (relative state to Earth), so a massive, close pass, which deflects Earth by km/s before t_ca,
//                needs a very different incoming path (even a bound one) to meet them.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MASSES = [1, 2, 5, 10];
const DISTS = [0.02, 0.05, 0.1, 0.2];
const H = 300;

async function runCase({ mass, d }) {
  const { DEFAULT_INTERLOPER } = await import('../js/interloper.js');
  const { measureDrift } = await import('../js/drift.js');
  const { interloperSystem, interloperConditions } = await import('../js/interloper.js');
  const { DAY, dateToT } = await import('../../../../solar/js/constants.js');
  const params = { ...DEFAULT_INTERLOPER, mass_jupiters: mass, d_ca_au: d };
  const t0 = Date.now();
  const cond = interloperConditions(params);
  const t1 = dateToT('2093-01-01');          // whole days from the epoch, so the daily samples land on t_ca
  const tYr = cond.tCa + 366 * DAY;           // where the "1 yr" values are read
  let sys, guardError = null;
  try {
    sys = interloperSystem(params, { frame: 'ecliptic', h: H, guard: false, warmStart: false });
  } catch (e) {
    return { mass, d, error: `solve: ${e.message}` };
  }
  const { interloperGuard } = await import('../js/interloper.js');
  let guard;
  try {
    guard = interloperGuard(sys, { t1, h: H, tBreak: cond.tCa });
  } catch (e) {
    guard = e.guard; guardError = e.message;
  }
  const dr = measureDrift({ params, sys12: sys, h: H, t1 });
  const S = dr.series, kCa = Math.round(cond.tCa / dr.sampleDt), kYr = Math.round(tYr / dr.sampleDt);
  let s11 = 0, s12 = 0, maxDd = 0, moonEmax = 0;
  for (let k = kCa; k <= kYr; k++) {
    s11 += 1 / S.sunDist11[k] ** 2; s12 += 1 / S.sunDist12[k] ** 2;
    maxDd = Math.max(maxDd, Math.abs(S.sunDist12[k] - S.sunDist11[k]));
    moonEmax = Math.max(moonEmax, S.moonE12[k]);
  }
  let moonDeMean = 0;
  for (let k = kCa + 1; k <= kYr; k++) moonDeMean += S.moonE12[k] - S.moonE11[k];
  moonDeMean /= kYr - kCa;
  return {
    mass, d,
    iterations: sys.solve.iterations, residualPos: sys.solve.residualPos, residualVel: sys.solve.residualVel,
    guardOk: !guardError, guardError,
    moonMinDistKm: guard.bodies.find(b => b.id === 'moon').minDist / 1e3,
    moonDe: S.moonE12[kYr] - S.moonE11[kYr], moonDeMean, moonEmax, moonA12: S.moonA12[kYr],
    earthDaKm: (S.embA12[kYr] - S.embA11[kYr]) / 1e3, earthDaPct: 100 * (S.embA12[kYr] - S.embA11[kYr]) / S.embA11[kYr],
    sunDistMaxKm: maxDd / 1e3, insolMeanPct: 100 * (s12 / s11 - 1),
    insol2092Pct: 100 * dr.summary.sun.perYear.find(y => y.year === 2092).meanInsolationRatioMinus1,
    moonDrKm: S.moonDr[kYr] / 1e3,
    tidalMoon: dr.ca.tides?.[2]?.interloper.linear,
    earthDe: S.embE12[kYr] - S.embE11[kYr],
    interloperEpoch: dr.interloperOrbit[0],          // heliocentric osculating orbit at the epoch
    wallMs: Date.now() - t0,
  };
}

if (!isMainThread) {
  for (const c of workerData.cases) parentPort.postMessage(await runCase(c));
} else {
  const args = process.argv.slice(2);
  const nw = Math.min(8, Number(args.includes('--workers') ? args[args.indexOf('--workers') + 1] : availableParallelism()));
  const cases = [];
  for (const mass of MASSES) for (const d of DISTS) cases.push({ mass, d });
  // largest first, round-robin over workers
  const buckets = Array.from({ length: nw }, () => []);
  cases.forEach((c, i) => buckets[i % nw].push(c));
  const t0 = Date.now();
  const results = [];
  await Promise.all(buckets.filter(b => b.length).map(b => new Promise((res, rej) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { cases: b } });
    w.on('message', r => { results.push(r); process.stderr.write(`  done ${r.mass} MJ ${r.d} AU (${r.wallMs ?? '-'} ms)\n`); });
    w.on('error', rej);
    w.on('exit', res);
  })));
  results.sort((a, b) => a.mass - b.mass || a.d - b.d);
  console.log('FICTION: Interloper scan (invented scenario on the real model). Span: epoch to 2093-01-01; "1yr" = t_ca + 366 d; h = 300 s.');
  console.log('mass MJ  d_ca AU  iter  guard  Moon tide  Moon de(1yr)  Moon de(mean)  Moon e max  Earth da km   (%)     Sun dist max km  insol mean %  insol 2092 %  Moon dr km(1yr)  Earth de   I: e, q AU at epoch');
  for (const r of results) {
    if (r.error) { console.log(`${String(r.mass).padStart(6)}  ${String(r.d).padStart(6)}  ERROR ${r.error}`); continue; }
    console.log([String(r.mass).padStart(6), String(r.d).padStart(7), String(r.iterations).padStart(5), (r.guardOk ? 'ok' : 'FAIL').padStart(6),
      r.tidalMoon.toExponential(2).padStart(10), r.moonDe.toExponential(2).padStart(12), r.moonDeMean.toExponential(2).padStart(13), r.moonEmax.toFixed(3).padStart(11),
      Math.round(r.earthDaKm).toLocaleString('en-GB').padStart(12), r.earthDaPct.toFixed(3).padStart(8), Math.round(r.sunDistMaxKm).toLocaleString('en-GB').padStart(16),
      r.insolMeanPct.toFixed(3).padStart(12), r.insol2092Pct.toFixed(3).padStart(13), Math.round(r.moonDrKm).toLocaleString('en-GB').padStart(15), r.earthDe.toFixed(4).padStart(9),
      `${r.interloperEpoch.e.toFixed(3)}, ${(r.interloperEpoch.q / 149597870700).toFixed(3)}${r.interloperEpoch.bound ? ' BOUND' : ''}`.padStart(20)].join(' '));
    if (!r.guardOk) console.log(`        ${r.guardError}`);
  }
  console.log(`Total ${((Date.now() - t0) / 1000).toFixed(0)} s on ${nw} workers.`);
  if (args.includes('--json')) writeFileSync(args[args.indexOf('--json') + 1], JSON.stringify(results, null, 1));
}
