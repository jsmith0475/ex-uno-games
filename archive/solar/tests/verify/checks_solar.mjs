// Checks for solar/: the independent reference (ref_solar.mjs) against itself, against JPL Horizons, and against
// the game's public API (solar/js: constants.js, system.js, interloper.js, bake.js) as solar/docs/CONTRACT.md defines it.
//
// The reference imports nothing from the game. This file imports the game only through the contract API, plus, only
// if the baked EphemerisTable exposes no readable method, the engine's ephemeris module's exported functions (found at
// run time by trying them, never by reading their source).
//
// Accuracy budget used for the bounds below:
//   REF_BUDGET = 10 m: the reference's own target (position, over the whole span). Checked in group A.
//   Game accuracy: if the game declares one (an export ACCURACY / DECLARED_ACCURACY from bake.js or system.js, or
//   table.accuracy, with a position in m and a velocity in m/s) that is used. Otherwise the STATED REQUIREMENT
//   GAME_REQ = 1 km position (heliocentric planets, geocentric Moon) and 3e-3 m/s velocity (1 km times the Moon's
//   mean motion 2.66e-6 rad/s, rounded up) is used: 1 km is two orders below the point-mass model's own error against
//   DE441 over the span (hundreds of km, group B), so the integration error is negligible against the model limits.
import * as R from './ref_solar.mjs';

const REF_BUDGET = 10;
const GAME_REQ = { pos: 1000, vel: 3e-3, source: 'stated requirement (the game declares no accuracy)' };
const SPAN_T1 = R.jdToT(R.END_JD);
const KM = 1e3;

// ------------------------------------------------------------------------------------------ game API loading
let _api = null;
async function gameApi() {
  if (_api) return _api;
  const mods = {}, missing = [];
  for (const m of ['constants', 'system', 'interloper', 'bake']) {
    // interloper.js is the Noah Protocol scenario's (FICTION) module; groups D check its arithmetic.
    const url = m === 'interloper' ? '../../../scenarios/noah-protocol/interloper/js/interloper.js' : `../../js/${m}.js`;
    try { mods[m] = await import(url); } catch (e) { missing.push(`solar/js/${m}.js (${String(e.message || e).split('\n')[0].slice(0, 120)})`); }
  }
  const need = { constants: ['EPOCH_JD_TDB', 'END_JD_TDB', 'DAY', 'AU', 'jdToT', 'tToJd', 'dateToT'], system: ['BODY_IDS', 'realSystem', 'REAL_DEFS'], interloper: ['DEFAULT_INTERLOPER', 'interloperSystem'], bake: ['bakeSolar'] };
  for (const [m, names] of Object.entries(need)) if (mods[m]) for (const n of names) if (!(n in mods[m])) missing.push(`solar/js/${m}.js export ${n}`);
  let acc = null;
  for (const m of [mods.bake, mods.system, mods.constants]) {
    const a = m && (m.DECLARED_ACCURACY || m.ACCURACY);
    if (a) { acc = parseAccuracy(a, 'game declares it'); if (acc) break; }
  }
  return (_api = { mods, missing, acc });
}
function parseAccuracy(a, source) {
  const p = a.pos_m ?? a.pos ?? a.position_m ?? a.position, v = a.vel_ms ?? a.vel ?? a.velocity_ms ?? a.velocity;
  return Number.isFinite(p) && Number.isFinite(v) ? { pos: p, vel: v, source } : null;
}
/** Records the "game API missing" failure; returns the api or null. */
async function requireApi(S, parts) {
  const api = await gameApi();
  const miss = api.missing.filter(m => parts.some(p => m.includes(`solar/js/${p}.js`)));
  if (miss.length) { S.ok('game API present (' + parts.join(', ') + ')', false, 'game API missing: ' + miss.join('; ')); return null; }
  return api;
}

// ------------------------------------------------------------------------------------------ EphemerisTable reader
const SKIP = /^(constructor|set|push|add|extend|bake|append|clear|reset|step|advance|build|write|load|save|dispose|toJSON|toString|valueOf)/i;
const PRIORITY = ['state', 'stateAt', 'bodyState', 'sample', 'at', 'get', 'global', 'position', 'positionAt', 'pos', 'posAt', 'r', 'eval', 'evaluate', 'interpolate', 'query'];
const toVec = x => {
  if (!x) return null;
  if (Array.isArray(x) || ArrayBuffer.isView(x)) return x.length >= 3 ? [x[0], x[1], x[2]] : null;
  if (typeof x.x === 'number') return [x.x, x.y, x.z];
  return null;
};
function normalize(ret, out, N, i) {
  const x = ret === undefined || ret === null || ret === true || ret === false || typeof ret === 'number' ? out : ret;
  if (!x) return null;
  if (Array.isArray(x) || ArrayBuffer.isView(x)) {
    if (x.length === 6 * N) return { r: [x[6 * i], x[6 * i + 1], x[6 * i + 2]], v: [x[6 * i + 3], x[6 * i + 4], x[6 * i + 5]] };
    if (x.length === 3 * N) return { r: [x[3 * i], x[3 * i + 1], x[3 * i + 2]], v: null };
    if (x.length === 6) return { r: [x[0], x[1], x[2]], v: [x[3], x[4], x[5]] };
    if (x.length === 3) return { r: [x[0], x[1], x[2]], v: null };
    return null;
  }
  if (typeof x === 'object') {
    const r = toVec(x.r ?? x.pos ?? x.position ?? x.p), v = toVec(x.v ?? x.vel ?? x.velocity);
    if (r) return { r, v };
    if (typeof x.x === 'number') return { r: [x.x, x.y, x.z], v: null };
  }
  return null;
}
function methodNames(obj) {
  const names = new Set();
  for (let o = obj; o && o !== Object.prototype; o = Object.getPrototypeOf(o))
    for (const k of Object.getOwnPropertyNames(o)) { try { if (typeof obj[k] === 'function' && !SKIP.test(k)) names.add(k); } catch { /* getter */ } }
  return [...names].sort((a, b) => ((PRIORITY.indexOf(a) + 1 || 99) - (PRIORITY.indexOf(b) + 1 || 99)));
}
/**
 * Find how to read body i's position (and velocity if available) at game time t from the baked table, by trying the
 * table's methods (and, failing that, the engine ephemeris module's exported functions) against the system's own t=0
 * state for Earth and the Moon. Returns { read(t, i) -> {r, v|null}, how } or { error, methods }.
 */
async function makeReader(table, sys) {
  const N = sys.ids.length, st = sys.state;
  const want = i => [st[6 * i], st[6 * i + 1], st[6 * i + 2]];
  const sigs = [
    ['(i, t)', (f, i, t) => [f(i, t), null]],
    ['(i, t, out6)', (f, i, t) => { const o = new Float64Array(6); return [f(i, t, o), o]; }],
    ['(i, t, out3)', (f, i, t) => { const o = new Float64Array(3); return [f(i, t, o), o]; }],
    ['(id, t)', (f, i, t) => [f(sys.ids[i], t), null]],
    ['(t, i)', (f, i, t) => [f(t, i), null]],
    ['(t)', (f, i, t) => [f(t), null]],
    ['(t, out6N)', (f, i, t) => { const o = new Float64Array(6 * N); return [f(t, o), o]; }],
    ['(t, i, out6)', (f, i, t) => { const o = new Float64Array(6); return [f(t, i, o), o]; }],
  ];
  const tryFn = (label, f) => {
    for (const [sl, call] of sigs) {
      try {
        const read = (t, i) => { const [ret, out] = call(f, i, t); return normalize(ret, out, N, i); };
        let good = true;
        for (const i of [3, 4, 9]) { const s = read(0, i); if (!s || R.norm(R.sub(s.r, want(i))) > 1) { good = false; break; } }
        if (good) {
          // a reader must also move with t (the Moon at t = 1 day differs from t = 0 by ~ 90 000 km)
          const a = read(0, 4), b = read(R.DAY, 4);
          if (a && b && R.norm(R.sub(a.r, b.r)) > 1e6) return { read, how: label + ' ' + sl };
        }
      } catch { /* not this one */ }
    }
    return null;
  };
  const names = methodNames(table);
  for (const k of names) { const r = tryFn('table.' + k, table[k].bind(table)); if (r) return r; }
  let modNames = [];
  try {
    const eph = await import('../../../engine/js/core/nbody/ephemeris.js');
    modNames = Object.keys(eph).filter(k => typeof eph[k] === 'function' && !/^[A-Z]/.test(k));
    for (const k of modNames) { const r = tryFn('ephemeris.' + k + '(table, ...)', (...a) => eph[k](table, ...a)); if (r) return r; }
  } catch { /* module missing */ }
  return { error: 'EphemerisTable reader not recognised', methods: names.concat(modNames.map(m => 'ephemeris.' + m)) };
}

// ------------------------------------------------------------------------------------------ reference runs (cached)
const cache = {};
/** Real system, ecliptic: production (TOL_POS) and tight (TOL_POS/16) dense runs over the span. */
function refReal() {
  if (cache.real) return cache.real;
  const sys = R.realSystemRef({ frame: 'ecliptic' });
  const prod = R.propagate(sys, SPAN_T1, { dense: true });
  const tight = R.propagate(sys, SPAN_T1, { dense: true, tolPos: R.TOL_POS / 16 });
  return (cache.real = { sys, prod, tight });
}
/** Relative position of body i (heliocentric; the Moon geocentric) from a state-at-t function. */
const relIdx = i => (i === 4 ? 3 : 0);
function relState(dense, t, i) {
  const a = dense.body(t, i), c = dense.body(t, relIdx(i));
  return { r: R.sub(a.r, c.r), v: R.sub(a.v, c.v) };
}
/** Reference error estimate per body (m): 2 x max |prod - tight| over a 1-day grid + 1 m roundoff floor. */
function refErrReal() {
  if (cache.errReal) return cache.errReal;
  const { prod, tight } = refReal(), N = 11, e = new Array(N).fill(0), ev = new Array(N).fill(0);
  for (let t = 0; t <= SPAN_T1; t += R.DAY) for (let i = 1; i < N; i++) {
    const a = relState(prod.dense, t, i), b = relState(tight.dense, t, i);
    e[i] = Math.max(e[i], R.norm(R.sub(a.r, b.r))); ev[i] = Math.max(ev[i], R.norm(R.sub(a.v, b.v)));
  }
  for (let t = 0; t <= SPAN_T1; t += R.DAY) {
    const a = prod.dense.body(t, 0), b = tight.dense.body(t, 0);
    e[0] = Math.max(e[0], R.norm(R.sub(a.r, b.r))); ev[0] = Math.max(ev[0], R.norm(R.sub(a.v, b.v)));
  }
  return (cache.errReal = { raw: e, pos: e.map(x => 2 * x + 1), vel: ev.map(x => 2 * x + 1e-6) });
}
function refIL(tolPos = R.TOL_POS) {
  const key = 'il' + tolPos;
  if (cache[key]) return cache[key];
  const sys = R.interloperSystemRef(undefined, { frame: 'ecliptic', tolPos });
  const run = R.propagate(sys, SPAN_T1, { dense: true, tolPos });
  return (cache[key] = { sys, run });
}

// ------------------------------------------------------------------------------------------ helpers
const fmtKm = x => (x / KM).toFixed(3);
const frameOf = (sys) => (sys.frame === 'ecliptic' ? s => s : R.gameToEcl);
/** Brent-free golden-section refinement of a minimum of f on [a, b]. */
function goldenMin(f, a, b, tol = 1e-3) {
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
  for (let k = 0; k < 200 && b - a > tol; k++) {
    if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); }
  }
  const t = fc < fd ? c : d;
  return { t, d: f(t) };
}
/** Global minimum of distance(t) over the span from a reader, grid `step` then golden refinement. */
function readerMinDistance(dist, step = R.DAY / 4) {
  let best = { t: 0, d: dist(0) };
  const ts = [];
  for (let t = 0; t < SPAN_T1; t += step) ts.push(t);
  ts.push(SPAN_T1);
  const ds = ts.map(dist);
  for (let k = 0; k < ts.length; k++) if (ds[k] < best.d) best = { t: ts[k], d: ds[k], k };
  if (best.k > 0 && best.k < ts.length - 1) best = goldenMin(dist, ts[best.k - 1], ts[best.k + 1], 1e-3);
  else best.end = true;
  return best;
}

// ------------------------------------------------------------------------------------------ groups
export const groups = [];

// ---------------------------------------------------------------- A. reference self-tests
groups.push({
  name: 'A. reference self-tests (DOP853, Hairer-Wanner coefficients)', fast: true, run(S) {
    // A1. Kepler two-body against the analytic solution (e = 0.6, a = 1 AU, solar GM, 10 orbits).
    const mu = R.GM.sun, a = R.AU, e = 0.6, P = 2 * Math.PI * Math.sqrt(a ** 3 / mu);
    const kep = tolPos => {
      const s0 = R.keplerState(mu, a, e, 0);
      const sys = { gms: Float64Array.from([mu, 0]), state: Float64Array.from([0, 0, 0, 0, 0, 0, ...s0.r, ...s0.v]) };
      const res = R.propagate(sys, 10 * P, { tolPos, dense: true });
      const ex = R.keplerState(mu, a, e, 10 * P);
      let dm = 0;
      for (let k = 1; k < 400; k++) { const t = 10 * P * k / 400 + 1234.5, s = res.dense.body(t, 1), x = R.keplerState(mu, a, e, t); dm = Math.max(dm, R.norm(R.sub(s.r, x.r))); }
      return { dr: R.norm(R.sub(R.pos(res.y, 1), ex.r)), dv: R.norm(R.sub(R.vel(res.y, 1), ex.v)), dense: dm, steps: res.steps };
    };
    const k0 = kep(R.TOL_POS), k100 = kep(R.TOL_POS * 100);
    const vBound = REF_BUDGET / a * Math.sqrt(mu / a);
    S.check('Kepler e=0.6, 10 orbits: final position error vs analytic', 0, k0.dr, REF_BUDGET, { unit: 'm', note: `bound = reference budget; ${k0.steps} steps` });
    S.check('Kepler: final velocity error vs analytic', 0, k0.dv, vBound, { unit: 'm/s', note: 'bound = 10 m budget x circular speed / a' });
    S.check('Kepler: dense-output position error, max of 399 interior times', 0, k0.dense, REF_BUDGET, { unit: 'm' });
    S.check('Kepler: error falls >= 10x for a 100x tighter tolerance (convergence)', 0, k0.dr / k100.dr, 0.1, { unit: 'ratio', note: `err(tol x100) = ${k100.dr.toExponential(2)} m` });

    // A2. Invariants of the 11-body real system over the span.
    const { sys, prod, tight } = refReal();
    const I0 = R.invariants(sys.gms, sys.state), I1 = R.invariants(sys.gms, prod.y);
    // bound: a 10 m error in the Sun-Jupiter separation (7.8e11 m) changes the energy by ~10/7.8e11 = 1.3e-11 relative
    S.check('real system: relative energy change over the span', 0, Math.abs((I1.E - I0.E) / I0.E), 1.3e-11, { note: '10 m on Jupiter\'s 7.8e11 m orbit' });
    S.check('real system: relative angular momentum change over the span', 0, R.norm(R.sub(I1.L, I0.L)) / R.norm(I0.L), 1.3e-11 / 2, { note: 'L ~ sqrt(a): half the energy bound' });
    S.info('real system: steps / rejected steps (production tolerance)', `${prod.steps} / ${prod.rejected}`, '', `TOL_POS = ${R.TOL_POS} m, vel ${R.TOL_POS * R.VEL_PER_POS} m/s; tight run ${tight.steps} steps`);

    // A3. Tolerance halving convergence.
    const ends = [1, 2, 4, 8].map(div => div === 1 ? prod.y : R.propagate(sys, SPAN_T1, { tolPos: R.TOL_POS / div }).y);
    const rel = (y, i) => R.sub(R.pos(y, i), R.pos(y, relIdx(i)));
    for (let k = 0; k < 3; k++) {
      let worst = 0, who = '';
      for (let i = 1; i < 11; i++) { const d = R.norm(R.sub(rel(ends[k], i), rel(ends[k + 1], i))); if (d > worst) { worst = d; who = R.IDS[i]; } }
      S.info(`tolerance halving: |y(T/${2 ** k}) - y(T/${2 ** (k + 1)})| at the span end, worst body`, worst, 'm', who);
    }
    const E = refErrReal();
    let worst = 0, who = '';
    E.raw.forEach((x, i) => { if (x > worst) { worst = x; who = R.IDS[i]; } });
    S.check('reference error estimate: max |y(T) - y(T/16)| over the span (1-day grid, all bodies)', 0, worst, REF_BUDGET / 2, { unit: 'm', note: `worst ${who} (heliocentric; Moon geocentric). Error bound used later = 2x this + 1 m` });
  },
});

// ---------------------------------------------------------------- B. reference vs JPL Horizons
groups.push({
  name: 'B. reference vs JPL Horizons DE441 at the 8 comparison epochs (model limits)', fast: true, run(S) {
    // Bound (fixed before measuring): the point-mass Newtonian model omits general relativity. For the same initial
    // state, the 1PN radial term changes the effective GM by eps ~ 3 GM_sun / (a c^2), which shifts the mean motion by
    // ~2 eps n, so the along-track error grows like 2 eps n t a. Bound = 3 x that + 20 km (unmodelled asteroids /
    // Kuiper belt / GM differences). The Moon (geocentric): the missing Earth J2 acts like eps = 1.5 J2 (R_E/a)^2
    // (J2 = 1.0826e-3, R_E = 6378.137 km); bound = 3 x 2 eps n t a + 20 km.
    const hz = R.horizons(), { prod } = refReal(), c2 = R.C_LIGHT ** 2;
    const stops = hz.jd.slice(1).map(R.jdToT);
    for (let i = 1; i < 11; i++) {
      const id = R.IDS[i], ci = relIdx(i);
      const h0 = R.sub(R.hzState(id, 0).slice(0, 3), R.hzState(R.IDS[ci], 0).slice(0, 3));
      const a = R.norm(h0);
      let eps, n;
      if (i === 4) { eps = 1.5 * 1.0826e-3 * (6378137 / a) ** 2; n = Math.sqrt((R.GM.earth + R.GM.moon) / a ** 3); }
      else { eps = 3 * R.GM.sun / (a * c2); n = Math.sqrt(R.GM.sun / a ** 3); }
      let worst = { ratio: -1 }; const notes = [];
      stops.forEach((t, k) => {
        const m = relState(prod.dense, t, i).r;
        const h = R.sub(R.hzState(id, k + 1).slice(0, 3), R.hzState(R.IDS[ci], k + 1).slice(0, 3));
        const err = R.norm(R.sub(m, h)), bound = 3 * 2 * eps * n * t * a + 20 * KM;
        notes.push(`${hz.dates[k + 1]}:${fmtKm(err)}`);
        if (err / bound > worst.ratio) worst = { ratio: err / bound, err, bound, date: hz.dates[k + 1], dist: R.norm(h) };
      });
      S.info(`${id}${i === 4 ? ' (geocentric)' : ' (heliocentric)'} error vs Horizons, km at each date`, '', '', notes.join(' '));
      S.check(`${id}: error vs Horizons at the worst date (${worst.date}) within the model-limit bound`, 0, worst.err / KM, worst.bound / KM, { unit: 'km', note: `distance ${fmtKm(worst.dist)} km, rel ${(worst.err / worst.dist).toExponential(2)}` });
    }
  },
});

// ---------------------------------------------------------------- C. game vs reference, real system
groups.push({
  name: 'C1. game vs reference: real system epoch state, constants, body table', fast: true, async run(S) {
    const api = await requireApi(S, ['constants', 'system']);
    if (!api) return;
    const { constants: K, system: Y } = api.mods;
    S.check('EPOCH_JD_TDB', R.EPOCH_JD, K.EPOCH_JD_TDB, 0);
    S.check('END_JD_TDB', R.END_JD, K.END_JD_TDB, 0);
    S.check('DAY', 86400, K.DAY, 0, { unit: 's' });
    S.check('AU (IAU 2012)', R.AU, K.AU, 0, { unit: 'm' });
    S.check('jdToT(2487195.5) (10 Aug 2097)', R.jdToT(2487195.5), K.jdToT(2487195.5), 1e-6, { unit: 's' });
    S.check('tToJd(jdToT(2486243.5))', 2486243.5, K.tToJd(K.jdToT(2486243.5)), 1e-9, { unit: 'd' });
    for (const d of ['2089-01-01', '2090-06-01T00:00', '2093-07-04T12:34:56', '2097-08-10']) S.check(`dateToT('${d}')`, R.dateToT(d), K.dateToT(d), 1e-6, { unit: 's' });
    S.ok('BODY_IDS as in the contract', JSON.stringify(Y.BODY_IDS) === JSON.stringify(R.IDS), JSON.stringify(Y.BODY_IDS));
    for (const frame of ['game', 'ecliptic']) {
      const g = frame === 'game' ? Y.realSystem() : Y.realSystem({ frame }), r = R.realSystemRef({ frame });
      S.ok(`[${frame}] ids, t = 0, frame`, JSON.stringify(Array.from(g.ids)) === JSON.stringify(R.IDS) && g.t === 0 && g.frame === frame, `t=${g.t} frame=${g.frame}`);
      const par = R.IDS.map((id, i) => (i === 0 ? -1 : id === 'moon' ? 3 : 0));
      S.ok(`[${frame}] parents (sun -1, moon -> earth, others -> sun)`, g.parents instanceof Int32Array && JSON.stringify(Array.from(g.parents)) === JSON.stringify(par), JSON.stringify(Array.from(g.parents || [])));
      let gmErr = 0; R.IDS.forEach((id, i) => { gmErr = Math.max(gmErr, Math.abs(g.gms[i] - r.gms[i]) / r.gms[i]); });
      S.check(`[${frame}] GM table (DE440), max relative difference`, 0, gmErr, 1e-15, { note: 'Float64Array' });
      S.ok(`[${frame}] state is a Float64Array(66)`, g.state instanceof Float64Array && g.state.length === 66);
      let dr = 0, dv = 0, wr = '', wv = '';
      R.IDS.forEach((id, i) => {
        const a = R.norm(R.sub(R.pos(g.state, i), R.pos(r.state, i))), b = R.norm(R.sub(R.vel(g.state, i), R.vel(r.state, i)));
        if (a > dr) { dr = a; wr = id; } if (b > dv) { dv = b; wv = id; }
      });
      S.check(`[${frame}] epoch positions (barycentre-shifted Horizons row 0), max difference`, 0, dr, 1e-3, { unit: 'm', note: 'contract: identical to 1 mm; worst ' + wr });
      S.check(`[${frame}] epoch velocities, max difference`, 0, dv, 1e-6, { unit: 'm/s', note: 'contract: 1e-6 m/s; worst ' + wv });
      let cm = [0, 0, 0, 0, 0, 0], M = 0;
      R.IDS.forEach((_, i) => { M += g.gms[i]; for (let k = 0; k < 6; k++) cm[k] += g.gms[i] * g.state[6 * i + k]; });
      S.check(`[${frame}] game barycentre position after the shift`, 0, Math.hypot(cm[0], cm[1], cm[2]) / M, 1e-3, { unit: 'm' });
      S.check(`[${frame}] game barycentre velocity after the shift`, 0, Math.hypot(cm[3], cm[4], cm[5]) / M, 1e-6, { unit: 'm/s' });
    }
  },
});

/** Comparison times for the baked tables: the 8 Horizons epochs + off-grid times. */
function comparisonTimes() {
  const hz = R.horizons();
  const extra = ['2089-01-01T00:00:01', '2089-03-17T05:43:21', '2090-06-01T07:13', '2093-07-04T12:34:56', '2096-02-29T03:00', '2097-09-01'];
  return [...hz.jd.slice(1).map((jd, k) => ({ t: R.jdToT(jd), label: hz.dates[k + 1] })), ...extra.map(d => ({ t: R.dateToT(d), label: d }))]
    .filter(x => x.t <= SPAN_T1);
}

groups.push({
  name: 'C2. game vs reference: real system positions from the game\'s bakeSolar table', fast: false, async run(S) {
    const api = await requireApi(S, ['constants', 'system', 'bake']);
    if (!api) return;
    const sys = api.mods.system.realSystem();
    const t0 = Date.now();
    const table = api.mods.bake.bakeSolar(sys, { t1: SPAN_T1 });
    S.info('bakeSolar(realSystem(), { t1: end of span }) wall time', (Date.now() - t0) / 1000, 's');
    const game = api.acc || parseAccuracy(table.accuracy || {}, 'table.accuracy') || GAME_REQ;
    S.info('game accuracy used in the bounds', `${game.pos} m, ${game.vel} m/s`, '', game.source);
    const rd = await makeReader(table, api.mods.system.realSystem());
    if (rd.error) { S.ok('EphemerisTable readable', false, rd.error + '; methods: ' + rd.methods.join(', ')); return; }
    S.info('EphemerisTable read with', rd.how);
    const toE = frameOf(sys), { prod } = refReal(), E = refErrReal();
    const gRel = (t, i) => {
      const a = rd.read(t, i), c = rd.read(t, relIdx(i));
      const s = toE(Float64Array.from([...R.sub(a.r, c.r), 0, 0, 0]));
      return [s[0], s[1], s[2]];
    };
    const times = comparisonTimes();
    for (let i = 0; i < 11; i++) {
      // bound: reference error estimate (2 x tolerance-halving difference + 1 m) + game accuracy
      const bound = E.pos[i] + game.pos;
      let worst = { err: -1 };
      for (const { t, label } of times) {
        let err;
        if (i === 0) { const g = rd.read(t, 0).r, s = toE(Float64Array.from([...g, 0, 0, 0])); err = R.norm(R.sub([s[0], s[1], s[2]], prod.dense.body(t, 0).r)); }
        else err = R.norm(R.sub(gRel(t, i), relState(prod.dense, t, i).r));
        if (err > worst.err) worst = { err, label };
      }
      const what = i === 0 ? 'barycentric' : i === 4 ? 'geocentric' : 'heliocentric';
      S.check(`${R.IDS[i]} ${what} position, worst of ${times.length} times (${worst.label})`, 0, worst.err, bound, { unit: 'm', note: `bound = ref ${E.pos[i].toFixed(1)} m + game ${game.pos} m` });
    }
  },
});

// ---------------------------------------------------------------- D. FICTION scenario: Interloper
const FICTION = 'FICTION scenario arithmetic (invented Interloper; only the mechanics are verified): ';

groups.push({
  name: 'D1. ' + FICTION + 'Interloper construction at the epoch', fast: true, async run(S) {
    const P = R.interloperParams();
    S.ok('the Interloper conditions file is labelled fiction', P.fiction === true, P.status);
    const { sys: ref } = refIL();
    const so = ref.solve;
    S.check('reference solve: position residual at t_ca', 0, so.residualPos, 1, { unit: 'm', note: `contract < 1 m; ${so.iterations} Newton iterations` });
    S.check('reference solve: velocity residual at t_ca', 0, so.residualVel, 1e-6, { unit: 'm/s', note: 'contract < 1e-6 m/s' });
    const api = await requireApi(S, ['constants', 'system', 'interloper']);
    if (!api) return;
    const IL = api.mods.interloper;
    S.ok('DEFAULT_INTERLOPER equals scenarios/noah-protocol/interloper/data/interloper_default.json', JSON.stringify(IL.DEFAULT_INTERLOPER) === JSON.stringify(P));
    const g = IL.interloperSystem(), gE = IL.interloperSystem(IL.DEFAULT_INTERLOPER, { frame: 'ecliptic' });
    S.ok('12 bodies, interloper last, parent sun', g.ids.length === 12 && g.ids[11] === 'interloper' && g.parents[11] === 0, JSON.stringify(Array.from(g.ids)));
    S.check('Interloper GM = 5 x gm_jupiter', ref.gms[11], g.gms[11], 1e-15, { rel: true, unit: 'm^3/s^2' });
    S.check('game solve: position residual at t_ca (as reported)', 0, g.solve?.residualPos, 1, { unit: 'm', note: `contract; ${g.solve?.iterations} iterations` });
    S.check('game solve: velocity residual at t_ca (as reported)', 0, g.solve?.residualVel, 1e-6, { unit: 'm/s' });

    // Bound on the epoch-state difference, derived: both epoch states solve F(X) = 0 to within (residual tolerance +
    // integration error to t_ca). A residual difference dF maps back as dX = J^-1 dF (J from the reference's Newton).
    // dF bound per component: pos 1 m (game contract) + ref residual + ref integration error + game accuracy;
    // vel 1e-6 m/s + ref residual + ref vel error + game vel accuracy. |dX_i| <= sum_j |Jinv_ij| dF_j.
    const game = api.acc || GAME_REQ;
    const errT = refILEpochError();
    S.info('reference epoch-state sensitivity to its tolerance: |X(TOL) - X(TOL/16)| (Interloper position)', errT.epochDiff, 'm');
    const eP = 1 + so.residualPos + errT.relPosTca + game.pos, eV = 1e-6 + so.residualVel + errT.relVelTca + game.vel;
    const Ji = so.Jinv, dF = [eP, eP, eP, eV, eV, eV];
    const bnd = Ji.map(row => row.reduce((s, x, j) => s + Math.abs(x) * dF[j], 0));
    const bPos = Math.hypot(bnd[0], bnd[1], bnd[2]), bVel = Math.hypot(bnd[3], bnd[4], bnd[5]);
    for (const [frame, gs, rs] of [['game', g, R.eclToGame(ref.state)], ['ecliptic', gE, ref.state]]) {
      const dr = R.norm(R.sub(R.pos(gs.state, 11), R.pos(rs, 11))), dv = R.norm(R.sub(R.vel(gs.state, 11), R.vel(rs, 11)));
      S.check(`[${frame}] Interloper epoch position, game - reference`, 0, dr, bPos, { unit: 'm', note: `bound = |J^-1| (dF): dF = ${eP.toFixed(1)} m, ${eV.toExponential(2)} m/s` });
      S.check(`[${frame}] Interloper epoch velocity, game - reference`, 0, dv, bVel, { unit: 'm/s' });
      // the other 11 bodies: Horizons row 0, moved only by the 12-body shift, which carries GM_I/sum(GM) of dX
      const f = ref.gms[11] / ref.gms.reduce((s, x) => s + x, 0);
      let wr = 0, wv = 0;
      for (let i = 0; i < 11; i++) { wr = Math.max(wr, R.norm(R.sub(R.pos(gs.state, i), R.pos(rs, i)))); wv = Math.max(wv, R.norm(R.sub(R.vel(gs.state, i), R.vel(rs, i)))); }
      S.check(`[${frame}] the 11 real bodies' epoch positions in the 12-body system, max difference`, 0, wr, 1e-3 + f * bPos, { unit: 'm', note: `1 mm + (GM_I/sum GM = ${f.toExponential(2)}) x Interloper bound` });
      S.check(`[${frame}] the 11 real bodies' epoch velocities in the 12-body system, max difference`, 0, wv, 1e-6 + f * bVel, { unit: 'm/s' });
      let cm = [0, 0, 0, 0, 0, 0], M = 0;
      for (let i = 0; i < 12; i++) { M += gs.gms[i]; for (let k = 0; k < 6; k++) cm[k] += gs.gms[i] * gs.state[6 * i + k]; }
      S.check(`[${frame}] 12-body barycentre velocity after the shift`, 0, Math.hypot(cm[3], cm[4], cm[5]) / M, 1e-6, { unit: 'm/s' });
    }
    // The game's own epoch state, propagated by the REFERENCE to t_ca, must meet the conditions (independent check of
    // the game's solve; bound = contract tolerance + the reference's integration error to t_ca).
    {
      const tca = so.tca, rr = R.dop853(R.nbodyRhs(gE.gms), 0, gE.state, tca, { atol: R.atolFor(12), h0: 600 }).y;
      const res = [0, 1, 2, 3, 4, 5].map(k => (rr[66 + k] - rr[18 + k]) - so.target[k]);
      S.check('game epoch state propagated by the reference: position residual at t_ca', 0, Math.hypot(res[0], res[1], res[2]), 1 + errT.relPosTca, { unit: 'm', note: `contract 1 m + ref integration error ${errT.relPosTca.toFixed(2)} m` });
      S.check('game epoch state propagated by the reference: velocity residual at t_ca', 0, Math.hypot(res[3], res[4], res[5]), 1e-6 + errT.relVelTca, { unit: 'm/s', note: `contract 1e-6 m/s + ref error ${errT.relVelTca.toExponential(2)} m/s` });
    }
    S.info('game solve as reported', `start=${g.solve?.start} scheme=${g.solve?.scheme} h=${g.solve?.h} iterations=${g.solve?.iterations}`);
    S.info('reference Interloper heliocentric distance / speed at the epoch', `${(R.norm(R.sub(R.pos(ref.state, 11), R.pos(ref.state, 0))) / R.AU).toFixed(4)} AU, ${(R.norm(R.sub(R.vel(ref.state, 11), R.vel(ref.state, 0))) / 1e3).toFixed(4)} km/s`);
  },
});

/** Reference integration error for the Interloper-Earth relative state at t_ca: production vs TOL_POS/16. */
function refILEpochError() {
  if (cache.ilErr) return cache.ilErr;
  const a = refIL(), b = refIL(R.TOL_POS / 16), tca = a.sys.solve.tca;
  const rel = (d, t) => { const I = d.body(t, 11), E = d.body(t, 3); return { r: R.sub(I.r, E.r), v: R.sub(I.v, E.v) }; };
  // the run from the production epoch state vs the run from the tight epoch state, both meeting the conditions:
  // the difference at t_ca is the residual difference, so measure the integration error with the SAME epoch state
  const sys = a.sys, tight = R.propagate(sys, tca, { tolPos: R.TOL_POS / 16, dense: true });
  const p = rel(a.run.dense, tca), q = rel(tight.dense, tca);
  return (cache.ilErr = { relPosTca: 2 * R.norm(R.sub(p.r, q.r)) + 1, relVelTca: 2 * R.norm(R.sub(p.v, q.v)) + 1e-6, epochDiff: R.norm(R.sub(R.pos(a.sys.state, 11), R.pos(b.sys.state, 11))), runs: { a, b } });
}
/** Reference error over the span for the Interloper run (2 x |T - T/16| + 1 m), per body pair with the Interloper and for Earth/Moon. */
function refILSpanError() {
  if (cache.ilSpan) return cache.ilSpan;
  const { a, b } = refILEpochError().runs;
  const e = new Array(12).fill(0);
  for (let t = 0; t <= SPAN_T1; t += R.DAY) {
    for (let i = 0; i < 11; i++) {
      const A = R.sub(a.run.dense.body(t, 11).r, a.run.dense.body(t, i).r), B = R.sub(b.run.dense.body(t, 11).r, b.run.dense.body(t, i).r);
      e[i] = Math.max(e[i], R.norm(R.sub(A, B)));
    }
    for (const i of [3, 4]) {
      const A = relState(a.run.dense, t, i).r, B = relState(b.run.dense, t, i).r;
      e[i === 3 ? 'earthHelio' : 'moonGeo'] = Math.max(e[i === 3 ? 'earthHelio' : 'moonGeo'] || 0, R.norm(R.sub(A, B)));
    }
  }
  const out = {};
  for (const k of Object.keys(e)) out[k] = 2 * e[k] + 1;
  return (cache.ilSpan = out);
}

groups.push({
  name: 'D2. ' + FICTION + 'closest approaches, Earth/Moon displacement, Moon eccentricity', fast: false, async run(S) {
    const P = R.interloperParams(), tcaNom = R.jdToT(P.t_ca_jd_tdb), dNom = P.d_ca_au * P.au_km * 1e3, vRel = P.v_rel_kms * 1e3;
    const { sys: ref, run } = refIL();
    const so = ref.solve;
    // Reference's own closest approach to Earth: root of r.v on the dense output.
    const apE = R.approaches(run.dense, 11, 3);
    // derived: dt = (d dv + v dr) / v^2 with the residuals, + root-finder tolerance 1e-4 s
    const dtRef = (dNom * so.residualVel + vRel * so.residualPos) / vRel ** 2 + 1e-4;
    S.check('reference: closest approach time to Earth vs t_ca (2090-06-01)', tcaNom, apE.global.t, dtRef + 1e-3, { unit: 's', note: 'bound: (d dv + v dr)/v^2 + 1e-4 s root tolerance + 1 ms' });
    S.check('reference: closest approach distance to Earth vs 0.1 AU', dNom, apE.global.d, so.residualPos + 1e-3, { unit: 'm' });
    const api = await requireApi(S, ['constants', 'system', 'interloper', 'bake']);
    if (!api) {
      // still show the reference's numbers
      for (let b = 0; b < 11; b++) { const a = R.approaches(run.dense, 11, b).global; S.info(`reference: minimum distance Interloper-${R.IDS[b]}`, (a.d / R.AU).toFixed(6), 'AU', `${R.tToJd(a.t).toFixed(4)} JD${a.end ? ' (span end)' : ''}`); }
      return;
    }
    const game = api.acc || GAME_REQ;
    const gsys = api.mods.interloper.interloperSystem();
    const t0 = Date.now();
    const table = api.mods.bake.bakeSolar(gsys, { t1: SPAN_T1 });
    S.info('bakeSolar(interloperSystem()) wall time', (Date.now() - t0) / 1000, 's');
    const rd = await makeReader(table, api.mods.interloper.interloperSystem());
    if (rd.error) { S.ok('EphemerisTable readable (Interloper)', false, rd.error + '; methods: ' + rd.methods.join(', ')); return; }
    const toE = frameOf(gsys);
    const gpos = (t, i) => { const s = toE(Float64Array.from([...rd.read(t, i).r, 0, 0, 0])); return [s[0], s[1], s[2]]; };
    const gdist = (i, j) => t => R.norm(R.sub(gpos(t, i), gpos(t, j)));
    const span = refILSpanError();

    // closest approach to Earth
    const gE = readerMinDistance(gdist(11, 3));
    const ePos = span[3] + game.pos;
    const dtBound = (dNom * (2 * game.vel) + vRel * ePos) / vRel ** 2 + 1e-3 + 1e-4;
    S.check('closest approach time to Earth: game - reference', apE.global.t, gE.t, dtBound, { unit: 's', note: 'bound: (d dv + v dr)/v^2 with game+ref errors + both finders\' tolerances' });
    S.check('closest approach distance to Earth: game - reference', apE.global.d, gE.d, ePos, { unit: 'm', note: `bound = ref ${span[3].toFixed(1)} m + game ${game.pos} m` });
    S.info('closest approach to Earth (game)', `${R.tToJd(gE.t).toFixed(6)} JD, ${(gE.d / R.AU).toFixed(9)} AU`);

    // minimum distances to all bodies
    for (let b = 0; b < 11; b++) {
      const a = R.approaches(run.dense, 11, b).global, g = readerMinDistance(gdist(11, b));
      const bound = span[b] + game.pos;
      S.check(`minimum distance Interloper-${R.IDS[b]}: game - reference`, a.d, g.d, bound, { unit: 'm', note: `ref ${(a.d / R.AU).toFixed(6)} AU at JD ${R.tToJd(a.t).toFixed(3)}${a.end ? ' (span end)' : ''}; game JD ${R.tToJd(g.t).toFixed(3)}` });
    }

    // Earth and Moon: Interloper model minus real model, at 2092-01-01 and 2097-08-10 (Earth heliocentric, Moon geocentric)
    const rr = refReal(), E = refErrReal();
    const rsys = api.mods.system.realSystem();
    const rtable = cache.gameRealTable || (cache.gameRealTable = api.mods.bake.bakeSolar(rsys, { t1: SPAN_T1 }));
    const rrd = await makeReader(rtable, api.mods.system.realSystem());
    if (rrd.error) { S.ok('EphemerisTable readable (real)', false, rrd.error); return; }
    const toER = frameOf(rsys);
    const grel = (reader, conv, t, i) => {
      const a = reader.read(t, i), c = reader.read(t, relIdx(i));
      const s = conv(Float64Array.from([...R.sub(a.r, c.r), ...(a.v && c.v ? R.sub(a.v, c.v) : [NaN, NaN, NaN])]));
      return { r: [s[0], s[1], s[2]], v: [s[3], s[4], s[5]] };
    };
    for (const date of ['2092-01-01', '2097-08-10']) {
      const t = R.dateToT(date);
      for (const i of [3, 4]) {
        const name = i === 3 ? 'Earth heliocentric' : 'Moon geocentric';
        const dRef = R.sub(relState(run.dense, t, i).r, relState(rr.prod.dense, t, i).r);
        const dGame = R.sub(grel(rd, toE, t, i).r, grel(rrd, toER, t, i).r);
        const eRefIL = i === 3 ? span.earthHelio : span.moonGeo;
        const bound = eRefIL + E.pos[i] + 2 * game.pos;
        S.check(`${date} ${name} position, Interloper minus real: game - reference`, 0, R.norm(R.sub(dGame, dRef)), bound, { unit: 'm', note: `|displacement| ref ${fmtKm(R.norm(dRef))} km, game ${fmtKm(R.norm(dGame))} km; bound = ref errors (both runs) + 2 x game` });
      }
    }

    // Moon's osculating geocentric eccentricity at the end of the span, each model
    const mu = R.GM.earth + R.GM.moon;
    for (const [label, reader, conv, dense, eRefPos] of [['real', rrd, toER, rr.prod.dense, E.pos[4]], ['Interloper', rd, toE, run.dense, span.moonGeo]]) {
      const rs = relState(dense, SPAN_T1, 4), eRef = R.eccentricity(rs.r, rs.v, mu);
      let gs = grel(reader, conv, SPAN_T1, 4);
      if (!Number.isFinite(gs.v[0])) {
        // no velocities in the table: 2nd-order backward difference (3 r(t) - 4 r(t-60) + r(t-120)) / 120
        const a = grel(reader, conv, SPAN_T1 - 60, 4).r, b = grel(reader, conv, SPAN_T1 - 120, 4).r;
        gs = { r: gs.r, v: R.scl(R.add(R.sub(R.scl(gs.r, 3), R.scl(a, 4)), b), 1 / 120) };
      }
      const eGame = R.eccentricity(gs.r, gs.v, mu);
      const dr = eRefPos + game.pos, dv = E.vel[4] + game.vel;
      const bound = 2 * dv / R.norm(rs.v) + 2 * dr / R.norm(rs.r);
      S.check(`Moon osculating geocentric e at 2097-09-01, ${label} model: game - reference`, eRef, eGame, bound, { note: `ref e = ${eRef.toFixed(7)}; bound 2 dv/v + 2 dr/r` });
    }
    const rsE = relState(run.dense, SPAN_T1, 4), rsR = relState(rr.prod.dense, SPAN_T1, 4);
    const earthEl = (d, t) => {
      const e = d.body(t, 3), sn = d.body(t, 0), r = R.sub(e.r, sn.r), v = R.sub(e.v, sn.v), m = R.GM.sun + R.GM.earth + R.GM.moon;
      return `a ${(1 / (2 / R.norm(r) - R.dot(v, v) / m) / R.AU).toFixed(5)} AU, e ${R.eccentricity(r, v, m).toFixed(5)}`;
    };
    S.info('reference Earth osculating heliocentric orbit (Earth-Moon GM) at 2097-09-01: real', earthEl(rr.prod.dense, SPAN_T1));
    S.info('reference Earth osculating heliocentric orbit at 2097-09-01: Interloper model', earthEl(run.dense, SPAN_T1), '', 'the FICTION flyby changes Earth\'s orbit');
    S.info('reference Moon e at 2097-09-01: real / Interloper', `${R.eccentricity(rsR.r, rsR.v, mu).toFixed(7)} / ${R.eccentricity(rsE.r, rsE.v, mu).toFixed(7)}`);
  },
});
