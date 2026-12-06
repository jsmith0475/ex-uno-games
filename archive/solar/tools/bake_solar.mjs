#!/usr/bin/env node
// Bake the real Solar System (solar/js/system.js realSystem, 11 bodies) over the game span 2089-01-01 ..
// 2097-09-01 TDB with solar/js/bake.js bakeSolar, and report wall time, size and the conserved-quantity drift.
//
//   node solar/tools/bake_solar.mjs [--h 300] [--sample 3600] [--out file.json] [--measure]
//
// --out      write the table as JSON (EphemerisTable.toJSON: float64 samples as base64; ~4/3 of the raw bytes)
// --measure  also measure what the defaults rest on (docs/SOLAR.md, "Step and sample spacing"):
//            read-back error of quintic Hermite for the Moon (about Earth) and Mercury (about the Sun) against a
//            table at half the spacing, over one year, for several sample spacings; and the step-halving
//            self-error at 2097-08-10 for several steps; and the cost of the engine's runtime NBodyEphemeris.
import { writeFileSync } from 'node:fs';
import { realSystem, BODY_IDS, PARENT } from '../js/system.js';
import { bakeSolar, bakedBytes, DEFAULT_H, DEFAULT_SAMPLE_DT, GAME_T1 } from '../js/bake.js';
import { jdToT, DAY } from '../js/constants.js';
import { NBody } from '../../engine/js/core/nbody/integrator.js';
import { NBodyEphemeris } from '../../engine/js/core/nbody/flight.js';

function parseArgs(argv) {
  const o = { h: DEFAULT_H, sample: DEFAULT_SAMPLE_DT, out: null, measure: false };
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (a === '--measure') { o.measure = true; continue; }
    if (a === '--help' || a === '-h') { o.help = true; continue; }
    const key = a.replace(/^--/, ''), val = argv[++k];
    if (!(key in o) || val === undefined) throw new Error(`bad argument '${a}'`);
    o[key] = key === 'out' ? val : Number(val);
  }
  return o;
}
const opts = parseArgs(process.argv.slice(2));
if (opts.help) { console.log('usage: node solar/tools/bake_solar.mjs [--h 300] [--sample 3600] [--out file.json] [--measure]'); process.exit(0); }

const sys = realSystem();
const MB = x => (x / 1e6).toFixed(2) + ' MB';
console.log(`real system, ${sys.ids.length} bodies, 2089-01-01 .. 2097-09-01 TDB (${(GAME_T1 / DAY).toFixed(0)} d), yoshida6, h <= ${opts.h} s, sample <= ${opts.sample} s`);
const table = bakeSolar(sys, { h: opts.h, sampleDt: opts.sample });
const s = table.stats;
console.log(`integrated ${s.steps} steps of ${table.meta.h} s in ${(s.wallMs / 1000).toFixed(2)} s wall`);
console.log(`samples: ${table.count} every ${table.dt} s; raw ${MB(table.byteSize)} (positions + velocities, float64)`);
console.log(`max |dE/E| = ${s.energyDriftMax.toExponential(2)}, max |dL|/|L| = ${s.angMomDriftMax.toExponential(2)} (at the samples)`);
if (opts.out) {
  const json = JSON.stringify(table);
  writeFileSync(opts.out, json);
  console.log(`wrote ${opts.out}: ${MB(json.length)} JSON`);
}
console.log('raw size of the whole span at other spacings:',
  [3600, 7200, 14400, 43200, 86400].map(d => `${d} s: ${MB(bakedBytes(sys.ids.length, GAME_T1, d))}`).join(', '));

if (opts.measure) {
  // 1. read-back error, one year
  console.log('\nread-back error (quintic Hermite) over 1 year, h = 300 s, vs a table at half the spacing:');
  const YR = 365 * DAY;
  for (const S of [1800, 3600, 7200, 14400, 28800, 43200, 86400]) {
    const A = bakeSolar(sys, { t1: YR, h: 300, sampleDt: S }), B = bakeSolar(sys, { t1: YR, h: 300, sampleDt: S / 2 });
    const res = [];
    for (const id of ['moon', 'mercury']) {
      let ep = 0, ev = 0;
      for (let k = 1; k < B.count; k += 2) {
        const t = k * B.dt, p = A.posAt(id, t), q = B.posAt(id, t), v = A.velAt(id, t), w = B.velAt(id, t);
        ep = Math.max(ep, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
        ev = Math.max(ev, Math.hypot(v[0] - w[0], v[1] - w[1], v[2] - w[2]));
      }
      res.push(`${id} ${ep.toExponential(2)} m, ${ev.toExponential(2)} m/s`);
    }
    console.log(`  sampleDt ${S} s: ${res.join('; ')}`);
  }
  // 2. step halving at 2097-08-10
  console.log('\nstep-halving self-error at 2097-08-10 (position relative to the parent, h vs h/2):');
  const T = jdToT(2487195.5), sysE = realSystem({ frame: 'ecliptic' });
  const runs = {};
  for (const h of [4800, 2400, 1200, 600, 300, 150]) {
    const nb = new NBody(sysE.gms, sysE.state, 0), t = Date.now();
    nb.advance(T, h);
    runs[h] = { s: nb.state, w: (Date.now() - t) / 1000 };
  }
  const rel = (st, id) => { const i = BODY_IDS.indexOf(id), j = BODY_IDS.indexOf(PARENT[id]); return [0, 1, 2].map(q => st[6 * i + q] - st[6 * j + q]); };
  for (const [a, b] of [[4800, 2400], [2400, 1200], [1200, 600], [600, 300], [300, 150]]) {
    const parts = BODY_IDS.filter(id => PARENT[id]).map(id => {
      const x = rel(runs[a].s, id), y = rel(runs[b].s, id);
      return `${id} ${Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]).toExponential(1)}`;
    });
    console.log(`  h ${a} vs ${b} (wall ${runs[a].w} s / ${runs[b].w} s): ${parts.join(' ')} m`);
  }
  // 3. runtime baking with the engine's NBodyEphemeris
  console.log('\nengine NBodyEphemeris({ sys }) at runtime:');
  for (const h of [300, 1200]) {
    const e = new NBodyEphemeris(null, { sys, h, sampleDt: 3600 });
    let t = Date.now();
    e.posAt('moon', T);
    const first = Date.now() - t;
    t = Date.now();
    for (let k = 1; k <= 20; k++) e.posAt('moon', T + k * e.span);
    console.log(`  h ${h} s: first read at 2097-08-10 ${first} ms; then ${((Date.now() - t) / 20).toFixed(1)} ms per new ${e.span / DAY}-day chunk; ${e._cp.size} checkpoints, ${MB(e.byteSize)} held`);
  }
}
