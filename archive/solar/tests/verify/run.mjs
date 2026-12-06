// solar/ physics verification report: the independent reference (ref_solar.mjs) against itself, JPL Horizons and
// the game's contract API (checks_solar.mjs).
//
//   node solar/tests/verify/run.mjs           full report
//   node solar/tests/verify/run.mjs --fast    quick subset (no baking)
//   node solar/tests/verify/run.mjs --only C  only the groups whose name starts with "C"
//   node solar/tests/verify/run.mjs --json F  also write the rows as JSON
//
// Every row prints the measured value, the bound and PASS / FAIL, or INFO. Exit code 1 if any check fails.
import { writeFileSync } from 'node:fs';

/** Check rows: { group, name, expected, actual, error, tol, unit, status: PASS | FAIL | INFO, note }. */
export class Suite {
  constructor() { this.rows = []; this.group = ''; }
  /** |actual - expected| <= tol (opts.rel: relative to |expected|). opts.unit, opts.note. */
  check(name, expected, actual, tol, opts = {}) {
    let error = Math.abs(actual - expected);
    if (opts.rel) error = expected !== 0 ? error / Math.abs(expected) : Math.abs(actual);
    const pass = Number.isFinite(error) && Number.isFinite(tol) && error <= tol;
    this.rows.push({ group: this.group, name, expected, actual, error, tol, rel: !!opts.rel, unit: opts.unit || '', status: pass ? 'PASS' : 'FAIL', note: opts.note || '' });
    return pass;
  }
  ok(name, cond, note = '') {
    this.rows.push({ group: this.group, name, expected: 'true', actual: String(!!cond), error: cond ? 0 : 1, tol: 0, rel: false, unit: '', status: cond ? 'PASS' : 'FAIL', note });
    return !!cond;
  }
  info(name, value, unit = '', note = '') {
    this.rows.push({ group: this.group, name, expected: '', actual: value, error: '', tol: '', rel: false, unit, status: 'INFO', note });
  }
  get failed() { return this.rows.filter(r => r.status === 'FAIL'); }
  get passed() { return this.rows.filter(r => r.status === 'PASS'); }
}

export function fmt(x) {
  if (typeof x === 'string') return x;
  if (x === undefined || x === null) return String(x);
  if (!Number.isFinite(x)) return String(x);
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1e7 || a < 1e-3) return x.toExponential(4);
  if (a >= 1000) return x.toFixed(1);
  return x.toPrecision(6);
}

export function printTable(rows, out = console.log) {
  const cols = ['status', 'name', 'expected', 'actual', 'error', 'tol', 'unit'];
  const head = { status: 'RESULT', name: 'CHECK', expected: 'EXPECTED', actual: 'MEASURED', error: 'ERROR', tol: 'BOUND', unit: 'UNIT' };
  const cell = (r, c) => (c === 'error' || c === 'tol') ? (r[c] === '' ? '' : fmt(r[c]) + (r.rel ? ' rel' : '')) : fmt(r[c]);
  const w = {};
  for (const c of cols) w[c] = Math.min(c === 'name' ? 96 : 18, Math.max(head[c].length, ...rows.map(r => cell(r, c).length)));
  const line = r => cols.map(c => (r === head ? head[c] : cell(r, c)).padEnd(w[c])).join('  ');
  let group = null;
  for (const r of rows) {
    if (r.group !== group) { group = r.group; out('\n== ' + group + ' =='); out(line(head)); }
    out(line(r) + (r.note ? '   # ' + r.note : ''));
  }
}

export async function runAll({ fast = false, only = null, log = null } = {}) {
  const S = new Suite();
  const mod = await import('./checks_solar.mjs');
  for (const g of mod.groups) {
    if (fast && !g.fast) continue;
    if (only && !only.some(p => g.name.startsWith(p))) continue;
    S.group = g.name;
    const t0 = Date.now();
    try { await g.run(S, !fast); } catch (e) { S.ok('group ran without throwing', false, String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); }
    if (log) log(`  [${((Date.now() - t0) / 1000).toFixed(1)} s] ${g.name}`);
  }
  return S;
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const args = process.argv.slice(2);
  const fast = args.includes('--fast');
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
  const t0 = Date.now();
  console.log(`solar/ physics verification (${fast ? 'fast subset' : 'full'}); reference: DOP853 (Hairer-Norsett-Wanner), independent of solar/js`);
  const S = await runAll({ fast, only, log: m => console.error(m) });
  printTable(S.rows);
  const info = S.rows.filter(r => r.status === 'INFO').length;
  console.log(`\n${S.passed.length} passed, ${S.failed.length} failed, ${info} informational rows; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  if (S.failed.length) { console.log('\nFAILED:'); printTable(S.failed); }
  if (args.includes('--json')) writeFileSync(args[args.indexOf('--json') + 1], JSON.stringify(S.rows, null, 1));
  process.exit(S.failed.length ? 1 : 0);
}
