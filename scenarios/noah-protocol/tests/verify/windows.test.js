// Independent check of the stub window provider (scenarios/noah-protocol/core/rendezvous.js) against scenarios/noah-protocol/tests/verify/windows_ref.mjs.
// Run from the repository root:   node --test scenarios/noah-protocol/tests/verify/windows.test.js
// Known defects are marked { todo } so they are reported, with numbers, without turning the suite red; the
// README in this folder lists what each test checks and why the tolerances are what they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from './windows_ref.mjs';
import { gmstRad, isoToMin } from '../../core/time.js';
import { createStubProvider, orbitRates, hohmann, STUB_ALLOWANCES as A, EARTH, passGeometry } from '../../core/rendezvous.js';
import { LIFT_SITES, FLEET_ORBITS } from '../../../../world/places.js';

const D = Math.PI / 180;
const P = createStubProvider();
const DAYS = 60;
const orbitOf = (o, extra = {}) => ({ incDeg: o.incDeg, raanDeg: o.raanDeg, altKm: o.altKm, argLatDeg: 37, epochMin: 0, ...extra });
const fmt = (x, d = 3) => Number(x).toFixed(d);
// The independent plane model: my own first-order J2 node rate, from the ship's epoch.
const planeModel = orbit => {
  const rates = R.secularRates(R.ALT_DATUM + orbit.altKm * 1000, orbit.incDeg * D);
  return t => ({ inc: orbit.incDeg * D, raan: orbit.raanDeg * D + rates.raanDot * (t - orbit.epochMin) * 60 });
};
const COMBOS = FLEET_ORBITS.flatMap(o => LIFT_SITES.map(s => ({ o, s, orbit: orbitOf(o) })));
const WIN = new Map(COMBOS.map(c => [c, P.windows({ site: c.s, orbit: c.orbit, from: 0, to: DAYS * 1440 })]));

// ---------------------------------------------------------------- 1. GMST
test('1. GMST: reference formulas reproduce the J2000 value', () => {
  const m = (Date.UTC(2000, 0, 1, 12) - R.GAME_EPOCH_MS) / 60000;
  // GMST at 2000-01-01 12:00 UT1 = 18.697374558 h (Astronomical Almanac); both references must agree.
  assert.ok(Math.abs(R.gmst1982(m) / (2 * Math.PI) * 24 - 18.697374558) * 3600 < 1e-3);
  assert.ok(Math.abs(R.gmst2006(m) / (2 * Math.PI) * 24 - 18.697374558) * 3600 < 2e-3);
});
test('1. GMST: time.js gmstRad within 0.2 s of IAU 2006 and IAU 1982 through 2097', t => {
  let worst = 0;
  for (const iso of ['2097-01-01T00:00:00Z', '2097-03-20T12:00:00Z', '2097-06-01T06:30:00Z', '2097-08-10T00:00:00Z', '2097-12-31T23:59:00Z']) {
    const m = isoToMin(iso);
    const d06 = R.angleToTimeSec(gmstRad(m), R.gmst2006(m)), d82 = R.angleToTimeSec(gmstRad(m), R.gmst1982(m));
    t.diagnostic(`${iso}: stub - IAU2006 = ${fmt(d06, 4)} s, stub - IAU1982 = ${fmt(d82, 4)} s`);
    worst = Math.max(worst, Math.abs(d06), Math.abs(d82));
  }
  assert.ok(worst < 0.2, `worst ${worst} s`);
});

// ---------------------------------------------------------------- 2. plane crossings
test(`2. plane crossing: every in-plane window launches with the site in the ship's plane (27 pairs, ${DAYS} days)`, t => {
  let worst = 0, n = 0;
  for (const c of COMBOS) {
    const plane = planeModel(c.orbit);
    for (const w of WIN.get(c)) {
      if (w.pass === 'plane-change') continue;
      const p = plane(w.launch);
      const ang = Math.abs(Math.asin(R.dot(R.orbitNormal(p.inc, p.raan), R.siteEci(c.s, w.launch)))) / D;
      worst = Math.max(worst, ang); n++;
    }
  }
  t.diagnostic(`${n} windows; worst angle of the site out of the plane at launch ${worst.toExponential(2)} deg`);
  assert.ok(worst < 0.01);
});
test('2. plane crossing: windows match brute-force crossings one to one, with the right pass label', t => {
  let worstDt = 0, missing = 0, extra = 0, wrongKind = 0;
  for (const c of COMBOS) {
    const ws = WIN.get(c).filter(w => w.pass !== 'plane-change');
    if (!ws.length) continue;
    const xs = R.crossings(c.s, planeModel(c.orbit), 0, DAYS * 1440, 1);
    for (const x of xs) {
      const w = ws.find(v => Math.abs(v.launch - x.t) < 0.5);
      if (!w) { missing++; continue; }
      worstDt = Math.max(worstDt, Math.abs(w.launch - x.t));
      if (w.pass !== x.kind) wrongKind++;
    }
    extra += ws.length - xs.length;
    // windows strictly inside [from, to)
    assert.ok(ws.every(w => w.launch >= 0 && w.launch < DAYS * 1440));
  }
  t.diagnostic(`worst launch-time difference ${fmt(worstDt * 60, 4)} s; missing ${missing}, extra ${extra}, wrong ascending/descending label ${wrongKind}`);
  assert.equal(missing, 0); assert.equal(extra, 0); assert.equal(wrongKind, 0);
  assert.ok(worstDt < 0.01);
});
test('2. plane crossing: what the convention costs (diagnostic): geodetic latitude and the J2 model over 60 days', t => {
  for (const s of LIFT_SITES) if (Math.abs(R.geodeticOffsetDeg(s.lat)) > 0.05) t.diagnostic(`${s.place}: latitude treated as geocentric; geodetic-geocentric = ${fmt(R.geodeticOffsetDeg(s.lat))} deg`);
  for (const o of FLEET_ORBITS) {
    const st = orbitRates(orbitOf(o)).raanDot * 1440 / D;
    const fit = R.fitJ2DriftAtMeanRadius({ meanR: EARTH.R + o.altKm * 1000, incRad: o.incDeg * D, days: 2 });
    const dO = (st - fit.raanDot * 86400 / D) * DAYS;
    t.diagnostic(`${o.id}: after ${DAYS} d the first-order node differs from a numerically integrated J2 orbit by ${fmt(dO)} deg ` +
      `(plane tilt ${fmt(Math.abs(dO) * Math.sin(o.incDeg * D))} deg, window time shift ~${fmt(Math.abs(dO) / 0.2507, 1)} min)`);
  }
});

// ---------------------------------------------------------------- 3. J2 rates
test('3. J2: the integrator reproduces the exact equatorial circular orbit (validates the reference)', () => {
  const r = EARTH.R + 420e3;
  const exact = Math.sqrt(R.MU / r ** 3 * (1 + 1.5 * R.J2 * (R.RE / r) ** 2));
  const fit = R.fitJ2Drift({ rStart: r, incRad: 0, days: 1 });
  assert.ok(Math.abs(fit.uDot / exact - 1) < 1e-9, `${fit.uDot} vs ${exact}`);
  assert.ok(fit.maxR - fit.minR < 1);
});
test('3. J2: stub node regression matches a numerically integrated orbit to 0.5 %', t => {
  for (const o of [...FLEET_ORBITS, { id: 'parking-200 @28.5', incDeg: 28.5, altKm: 200 }]) {
    const st = orbitRates(o).raanDot / 60;
    const fit = R.fitJ2DriftAtMeanRadius({ meanR: EARTH.R + o.altKm * 1000, incRad: o.incDeg * D, days: 3 });
    const rel = st / fit.raanDot - 1;
    t.diagnostic(`${o.id}: stub ${fmt(st * 86400 / D, 4)} deg/day, integrated ${fmt(fit.raanDot * 86400 / D, 4)} deg/day (${fmt(rel * 100, 3)} %)`);
    assert.ok(Math.abs(rel) < 0.005);
  }
});
test('3. J2: stub argument-of-latitude rate is the first-order mean-element rate; vs a geometric orbit it is a ~10 km altitude convention', t => {
  for (const o of [...FLEET_ORBITS, { id: 'parking-200 @6', incDeg: 6, altKm: 200 }]) {
    const st = orbitRates(o).uDot / 60;
    const theory = R.secularRates(EARTH.R + o.altKm * 1000, o.incDeg * D);
    assert.ok(Math.abs(st / theory.uDot - 1) < 1e-7, 'stub uDot is not the standard dM/dt + domega/dt');
    const a = EARTH.R + o.altKm * 1000;
    const f0 = R.fitJ2DriftAtMeanRadius({ meanR: a, incRad: o.incDeg * D, days: 3 });
    const f1 = R.fitJ2DriftAtMeanRadius({ meanR: a + 5000, incRad: o.incDeg * D, days: 3 });
    const off = (st - f0.uDot) / ((f1.uDot - f0.uDot) / 5000);
    const kep = Math.sqrt(R.MU / a ** 3);
    t.diagnostic(`${o.id}: stub ${fmt(st * 86400 / D)} deg/day, integrated (mean radius = R+alt) ${fmt(f0.uDot * 86400 / D)}, ` +
      `difference ${fmt((st - f0.uDot) * 86400 / D)} deg/day = the rate of a geometric orbit ${fmt(-off / 1000, 2)} km lower; ` +
      `J2 adds ${fmt((st - kep) * 86400 / D)} deg/day to Kepler`);
    assert.ok(Math.abs(off) < 12e3, 'more than the first-order short-period amplitude 1.5 J2 R^2/a');
  }
});

// ---------------------------------------------------------------- 4. azimuth
test('4. azimuth: stub azimuth equals the azimuth of the plane at the site (inertial), all windows', t => {
  let worst = 0;
  for (const c of COMBOS) {
    const plane = planeModel(c.orbit);
    for (const w of WIN.get(c)) {
      if (w.pass === 'plane-change') { assert.equal(w.azimuthDeg, 90); continue; }
      const p = plane(w.launch);
      const az = R.azimuthFromPlane(c.s, w.launch, R.orbitNormal(p.inc, p.raan));
      worst = Math.max(worst, Math.abs(az - w.azimuthDeg));
      if (w.pass === 'ascending') assert.ok(az < 90 + 1e-6); else assert.ok(az > 90 - 1e-6);
    }
  }
  t.diagnostic(`worst |stub - geometric| = ${fmt(worst, 4)} deg (stub rounds to 0.1 deg)`);
  assert.ok(worst <= 0.0501);
});
test('4. azimuth (diagnostic): the shown azimuth is inertial; the ground-relative heading differs', t => {
  const vp = Math.sqrt(R.MU / (R.ALT_DATUM + 200e3));
  for (const [sn, on] of [['Cape Canaveral', 'orbit-escort'], ['Kourou', 'orbit-marshal'], ['Kourou', 'orbit-holding-low']]) {
    const s = LIFT_SITES.find(x => x.place === sn), o = FLEET_ORBITS.find(x => x.id === on);
    const b = Math.asin(Math.cos(o.incDeg * D) / Math.cos(s.lat * D)), vr = 465.1 * Math.cos(s.lat * D);
    const rel = Math.atan2(vp * Math.sin(b) - vr, vp * Math.cos(b)) / D;
    t.diagnostic(`${sn} -> ${on}: inertial ${fmt(b / D, 2)} deg, relative to the turning ground ${fmt(rel, 2)} deg`);
  }
});

// ---------------------------------------------------------------- 5. delta-v
test('5. delta-v: Hohmann dv and half period agree with vis-viva', t => {
  for (const o of FLEET_ORBITS) {
    const s = hohmann(200, o.altKm), r = R.hohmannVisViva(EARTH.R + 200e3, EARTH.R + o.altKm * 1000, EARTH.mu);
    t.diagnostic(`200 -> ${o.altKm} km: stub ${fmt(s.dv, 4)} m/s, ${fmt(s.halfMin, 5)} min; vis-viva ${fmt(r.dv, 4)} m/s, ${fmt(r.halfSec / 60, 5)} min`);
    assert.ok(Math.abs(s.dv - r.dv) < 1e-6); assert.ok(Math.abs(s.halfMin - r.halfSec / 60) < 1e-9);
  }
});
test('5. delta-v: ascent = v(200 km) + 1800 - 465.1 cos(lat) sin(az); pieces and total', t => {
  let worst = 0, sumMismatch = 0;
  const vp = Math.sqrt(EARTH.mu / (EARTH.R + 200e3));
  for (const c of COMBOS) for (const w of WIN.get(c)) {
    const az = w.pass === 'plane-change' ? 90 : Math.asin(Math.cos(c.o.incDeg * D) / Math.cos(c.s.lat * D)) / D;
    const exp = vp + 1800 - 465.1 * Math.cos(c.s.lat * D) * Math.sin(az * D);
    worst = Math.max(worst, Math.abs(exp - w.dv.ascent));
    assert.equal(w.dv.transfer, Math.round(R.hohmannVisViva(EARTH.R + 200e3, EARTH.R + c.o.altKm * 1000, EARTH.mu).dv));
    assert.ok(w.dv.docking >= 30, 'docking allowance plus the out-of-plane trim');
    const sum = w.dv.ascent + w.dv.plane + w.dv.transfer + w.dv.docking;
    if (sum !== w.dv.total) sumMismatch++;
    assert.ok(Math.abs(sum - w.dv.total) <= 2);
  }
  t.diagnostic(`worst |ascent - formula| ${fmt(worst, 3)} m/s (rounding); windows whose rounded pieces do not add up to the shown total: ${sumMismatch}`);
  assert.ok(worst <= 0.6);
  // the rotation speed itself
  assert.ok(Math.abs(EARTH.omega * EARTH.R - 465.1) < 0.05);
  const b = 45 * D, vr = 409;
  t.diagnostic(`exact vector form sqrt(vp^2 + vr^2 - 2 vp vr sin az) vs stub vp - vr sin az at az=45: +${fmt(Math.sqrt(vp * vp + vr * vr - 2 * vp * vr * Math.sin(b)) - (vp - vr * Math.sin(b)), 1)} m/s (at az=90: 0)`);
});

// ---------------------------------------------------------------- 6. phasing
function phasing(models, days = DAYS) {
  const out = {};
  for (const c of COMBOS) for (const w of P.windows({ site: c.s, orbit: c.orbit, from: 0, to: days * 1440 })) for (const m of models) {
    const r = R.reflyWindow(c.s, c.orbit, w, m, A);
    ((out[m] ??= {})[c.o.id] ??= []).push(r);
  }
  return out;
}
const summary = rs => {
  const v = rs.map(r => r.missKm).sort((a, b) => a - b);
  return { n: v.length, med: v[v.length >> 1], p90: v[Math.floor(v.length * 0.9)], max: v.at(-1),
    along: Math.max(...rs.map(r => Math.abs(r.alongKm))), cross: Math.max(...rs.map(r => Math.abs(r.crossKm))) };
};
const PH = phasing(['asStub', 'j2', 'j2Fixed']);
const report = (t, m) => { for (const [id, rs] of Object.entries(PH[m])) { const s = summary(rs); t.diagnostic(`${m} ${id}: n=${s.n} miss median ${fmt(s.med, 1)} km, p90 ${fmt(s.p90, 1)}, max ${fmt(s.max, 1)}; max along-track ${fmt(s.along, 1)}, cross-track ${fmt(s.cross, 1)} km`); } };

// History: the first stub moved the lift at Kepler rate and the ship with J2, and missed by up to 3,900 km. It was
// fixed (both at J2 along-track rates) on 5 Dec 2026; the 'asStub' model in the reference re-creates the old
// assumption and is kept only as a diagnostic.
test('6. phasing (diagnostic): the old Kepler-lift assumption, for the record', t => { report(t, 'asStub'); });
test('6. phasing, consistent J2 for lift and ship: along-track miss under 10 km', t => {
  report(t, 'j2');
  for (const rs of Object.values(PH.j2)) assert.ok(summary(rs).along < 10);
});
test('6. phasing: the out-of-plane miss left by node drift during the wait is paid for in the docking dv', t => {
  let worst = 0;
  for (const c of COMBOS) {
    const ws = P.windows({ site: c.s, orbit: c.orbit, from: 0, to: DAYS * 1440 });
    const rs = PH.j2[c.o.id].filter(r => true);
    ws.forEach(w => {
      const r = R.reflyWindow(c.s, c.orbit, w, 'j2', A);
      const v = Math.sqrt(EARTH.mu / (EARTH.R + c.o.altKm * 1000));
      const need = v * Math.abs(r.crossKm) * 1000 / (EARTH.R + c.o.altKm * 1000);   // small-angle plane trim
      worst = Math.max(worst, need - (w.dv.docking - 30));
    });
  }
  t.diagnostic(`worst trim the docking dv does not cover: ${fmt(worst, 1)} m/s`);
  assert.ok(worst < 15);
});
test('6. phasing, consistent J2 with the proposed wait fix: along-track miss under 5 km', t => {
  report(t, 'j2Fixed');
  for (const rs of Object.values(PH.j2Fixed)) assert.ok(summary(rs).along < 5);
});
test('6. phasing, consistent J2 with the wait fix: cross-track (differential node regression) under 50 km', { todo: 'LIMITATION, priced: the lift\'s node regresses faster than the ship\'s during the wait; up to ~70 km out of plane. The stub adds the trim to dv.docking (see the test above) rather than aiming the launch at the future plane.' }, t => {
  for (const [id, rs] of Object.entries(PH.j2Fixed)) {
    const s = summary(rs), vT = Math.sqrt(R.MU / (EARTH.R + FLEET_ORBITS.find(o => o.id === id).altKm * 1000));
    t.diagnostic(`${id}: worst cross-track ${fmt(s.cross, 1)} km -> plane trim ~${fmt(vT * s.cross * 1000 / (EARTH.R + FLEET_ORBITS.find(o => o.id === id).altKm * 1000), 0)} m/s`);
  }
  for (const rs of Object.values(PH.j2Fixed)) assert.ok(summary(rs).cross < 50);
});
test('6. phasing (diagnostic): aiming the launch at the plane the ship will have at arrival removes most cross-track', t => {
  const out = phasing(['j2FixedPlane'], 10).j2FixedPlane;
  for (const [id, rs] of Object.entries(out)) { const s = summary(rs); t.diagnostic(`j2FixedPlane ${id}: n=${s.n} median ${fmt(s.med, 1)} km, p90 ${fmt(s.p90, 1)}, max ${fmt(s.max, 1)} (max cases: the wait wraps to the next synodic cycle)`); }
});

// ---------------------------------------------------------------- 7. plane change
test('7. plane change: launch at the closest approach to the plane, separation = |lat| - inc, dv = 2 v sin(di/2)', t => {
  let worstDt = 0, worstSep = 0, n = 0;
  const vp = Math.sqrt(EARTH.mu / (EARTH.R + 200e3));
  for (const c of COMBOS) {
    const ws = WIN.get(c).filter(w => w.pass === 'plane-change');
    if (!ws.length) continue;
    const di = Math.abs(c.s.lat) - c.o.incDeg;
    const cas = R.closestApproaches(c.s, planeModel(c.orbit), 0, DAYS * 1440, 2);
    assert.equal(cas.length, ws.length, `${c.s.place}/${c.o.id}: ${cas.length} closest approaches vs ${ws.length} windows`);
    for (const w of ws) {
      const ca = cas.reduce((b, x) => Math.abs(x.t - w.launch) < Math.abs(b.t - w.launch) ? x : b);
      worstDt = Math.max(worstDt, Math.abs(ca.t - w.launch)); worstSep = Math.max(worstSep, Math.abs(ca.sepDeg - di));
      assert.ok(Math.abs(w.dv.plane - 2 * vp * Math.sin(di * D / 2)) <= 0.5);
      n++;
    }
    const o = R.planeChangeOptions(EARTH.R + 200e3, EARTH.R + c.o.altKm * 1000, di * D);
    t.diagnostic(`${c.s.place} -> ${c.o.id}: di ${fmt(di, 2)} deg; transfer+plane: stub (at 200 km) ${fmt(o.separateAtParking, 0)} m/s, ` +
      `at target ${fmt(o.separateAtTarget, 0)}, combined with circularisation ${fmt(o.combinedWithCirc, 0)}, best split ${fmt(o.bestSplit.dv, 0)} (${fmt(o.bestSplit.f * 100, 0)} % at perigee)`);
  }
  t.diagnostic(`${n} plane-change windows; worst time from the true closest approach ${fmt(worstDt * 60, 2)} s; worst separation error ${worstSep.toExponential(2)} deg`);
  assert.ok(worstDt < 0.05); assert.ok(worstSep < 1e-4);
});

// ---------------------------------------------------------------- 8. edge cases and landing
test('8. edge: latitude exactly equal to inclination gives one window per day, not two at the same minute', t => {
  const ws = P.windows({ site: { lat: 28.5, lon: -80.58 }, orbit: { incDeg: 28.5, raanDeg: 160, altKm: 780, argLatDeg: 0, epochMin: 0 }, from: 0, to: 3 * 1440 });
  t.diagnostic(ws.map(w => `${fmt(w.launch, 2)} ${w.pass}`).join(', '));
  for (let i = 1; i < ws.length; i++) assert.ok(ws[i].launch - ws[i - 1].launch > 1);
});
test('8. edge: Cape Canaveral (28.49) to the 28.5 deg ring: two distinct passes ~13 min apart, near due east', t => {
  const c = COMBOS.find(x => x.s.place === 'Cape Canaveral' && x.o.id === 'orbit-marshal');
  const ws = WIN.get(c).slice(0, 4);
  t.diagnostic(ws.map(w => `${fmt(w.launch, 2)} ${w.pass} az ${w.azimuthDeg} dv ${w.dv.total}`).join('; '));
  assert.ok(ws[1].launch - ws[0].launch > 10 && ws[1].launch - ws[0].launch < 16);
  assert.ok(ws.every(w => Math.abs(w.azimuthDeg - 90) < 1 && w.dv.plane === 0));
});
test('8. edge: no NaN anywhere, including an equatorial orbit over an equatorial site', () => {
  for (const c of COMBOS) for (const w of WIN.get(c)) for (const v of [w.launch, w.insert, w.arrive, w.waitMin, w.azimuthDeg, ...Object.values(w.dv)]) assert.ok(Number.isFinite(v));
  const ws = P.windows({ site: { lat: 0, lon: 0 }, orbit: { incDeg: 0, raanDeg: 0, altKm: 420, argLatDeg: 0, epochMin: 0 }, from: 0, to: 3000 });
  assert.ok(ws.length >= 1 && ws.every(w => Number.isFinite(w.launch) && w.dv.plane === 0));
});
test('8. edge: re-anchored orbit (epochMin != 0) gives the same windows as the original', () => {
  const o = FLEET_ORBITS[1], s = LIFT_SITES[0], base = orbitOf(o);
  const t0 = 4321, r = orbitRates(base);
  const re = { ...base, epochMin: t0, raanDeg: base.raanDeg + r.raanDot * t0 / D, argLatDeg: base.argLatDeg + r.uDot * t0 / D };
  const a = P.windows({ site: s, orbit: base, from: 5000, to: 9000 }), b = P.windows({ site: s, orbit: re, from: 5000, to: 9000 });
  assert.equal(a.length, b.length);
  a.forEach((w, i) => { assert.ok(Math.abs(w.launch - b[i].launch) < 1e-6); assert.ok(Math.abs(w.waitMin - b[i].waitMin) < 1e-4); });
});
// landing() (fixed 5 Dec 2026): touchdown is at a pass of the site under the plane, and only at a pass where a
// craft leaving the ship at `from` can phase (in the 200 km orbit, at independently computed J2 rates) to be 30 deg
// short of the site when it deorbits.
test('8. landing: touchdown at a plane crossing, reachable by phasing from the ship', t => {
  let n = 0;
  for (const c of COMBOS) for (let from = 0; from < 10 * 1440; from += 997) {
    const L = P.landing({ site: c.s, orbit: c.orbit, from });
    assert.ok(Number.isFinite(L.touchdown) && L.deorbit >= from && L.touchdown - L.deorbit === A.entryMin);
    const ws = P.windows({ site: c.s, orbit: c.orbit, from: L.touchdown - 1e-3, to: L.touchdown + 1e-3 });
    assert.equal(ws.length, 1, 'touchdown is at a pass of the site under the plane');
    const plane = planeModel(c.orbit)(L.touchdown);
    const uSite = R.argLatOf(R.siteEci(c.s, L.touchdown), plane.inc, plane.raan);
    const rS = R.secularRates(R.ALT_DATUM + c.o.altKm * 1000, c.o.incDeg * D), rP = R.secularRates(R.ALT_DATUM + 200e3, c.o.incDeg * D);
    const uShipAtDeorbit = c.orbit.argLatDeg * D + rS.uDot * (L.deorbit - c.orbit.epochMin) * 60;
    const want = uSite - 30 * D;
    const behind = ((want - uShipAtDeorbit) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);   // the craft must gain this
    const gainable = (rP.uDot - rS.uDot) * (L.deorbit - from) * 60;
    assert.ok(gainable + 0.02 >= behind, `phasing needs ${behind} rad, has ${gainable}`);
    n++;
  }
  t.diagnostic(`${n} landings checked`);
});
