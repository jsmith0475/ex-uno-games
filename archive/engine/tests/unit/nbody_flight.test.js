// Flying in n-body gravity (docs/NBODY_FLIGHT.md, A1 to A6): the n-body ephemeris, the tidal gravity model, the
// symplectic rails, propagate(), the gravity mode and saves. Tolerances are stated beside each check with where they
// come from; the measurements behind them are in the pull request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../../js/lib/three.module.min.js';
import { Orbit } from '../../js/core/orbit.js';
import { SYSTEM, buildSystem } from '../../js/core/bodies.js';
import { CONIC_EPHEMERIS } from '../../js/core/ephemeris.js';
import { CENTRAL_GRAVITY } from '../../js/core/gravity.js';
import { CONIC_TRAJECTORY } from '../../js/core/trajectory_provider.js';
import { World } from '../../js/core/world.js';
import { Craft } from '../../js/core/craft.js';
import { NBody } from '../../js/core/nbody/integrator.js';
import { systemFromGame } from '../../js/core/nbody/initial.js';
import { bakeEphemeris } from '../../js/core/nbody/ephemeris.js';
import {
  NBodyEphemeris, NBodyGravity, NBodyTrajectory, propagate, setGravityMode, gravityMode, keplerDrift, providersFor,
} from '../../js/core/nbody/flight.js';

const Y = new Vector3(0, 1, 0);
const same = (a, b) => a.x === b.x && a.y === b.y && a.z === b.z;
const arr = v => [v.x, v.y, v.z];
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function capsule() {
  const c = new Craft('Test Capsule');
  const [pod] = c.setRoot('pod_acorn');
  c.attachStack('chute', pod.id, 'top');
  c.autoStage();
  return c;
}

/** Run f with the stock system in n-body mode, and put it back in conic mode afterwards whatever happens. */
function inNBody(f) {
  setGravityMode(SYSTEM, 'nbody');
  try { return f(); } finally { setGravityMode(SYSTEM, 'conic'); }
}

/** A vessel-like object for the trajectory provider (its body, state and orbit). */
function particle(body, pos, vel, t) {
  return { body, pos: pos.clone(), vel: vel.clone(), orbit: Orbit.fromState(pos, vel, body.gm, t) };
}

/** A state 400 km outside Pell's SOI, in Verda's frame, closing on Pell (as seams_trajectory.test.js). */
function towardPell(t) {
  const pell = SYSTEM.byId.pell;
  const pp = pell.posAt(t), pv = pell.velAt(t), out = pp.clone().normalize();
  const vel = pv.clone().addScaledVector(out, 400).add(new Vector3().crossVectors(Y, out).multiplyScalar(250));
  return { pos: pp.clone().addScaledVector(out, -(pell.soi + 400000)), vel };
}

const LAMP = {
  id: 'lamp', name: 'Lamp', type: 'star', parent: null, radius: 1e8, gm: 5e17, rotPeriod: 400000, color: 0xffffff,
  seed: 7, sciMult: 1, spaceBorder: 1e9, surface: 'helion',
};
const CLOD = {
  id: 'clod', name: 'Clod', type: 'planet', parent: 'lamp', radius: 1e5, surfaceG: 1.5, rotPeriod: 20000,
  orbit: [5e9, 0, 0, 0, 0, 0.5], color: 0x808080, seed: 9, sciMult: 2, spaceBorder: 3e4, relief: [-7000, 7000], surface: 'pell',
};

// ------------------------------------------------------------------------------------------ A1: ephemeris
test('n-body ephemeris: the same t gives the same bits whatever was read before (and matches bakeEphemeris)', () => {
  const sys = systemFromGame(SYSTEM, 0);
  const a = new NBodyEphemeris(SYSTEM, { sys, chunkSamples: 48, maxChunks: 2 });
  const b = new NBodyEphemeris(SYSTEM, { sys, chunkSamples: 48, maxChunks: 2 });
  const day = 86400;
  const times = [0, 1234.5, 0.6 * day, 1.0 * day, 1.7 * day, 3.3 * day, 5.05 * day, 7.9 * day, -0.4 * day, -2.6 * day];
  const ids = ['helion', 'verda', 'pell', 'ost', 'brim', 'nym'];
  const read = (e, t) => ids.flatMap(id => ['posAt', 'velAt', 'globalPosAt', 'globalVelAt'].flatMap(f => arr(e[f](SYSTEM.byId[id], t))));
  const fwd = times.map(t => read(a, t));
  // b: backwards and scattered, with chunks evicted in between (maxChunks 2), so most are rebuilt from checkpoints
  const order = times.map((t, i) => i).reverse();
  order.splice(3, 0, 7, 1, 5);
  const got = new Map();
  for (const i of order) got.set(i, read(b, times[i]));
  for (let i = 0; i < times.length; i++) assert.deepEqual(got.get(i), fwd[i], `t = ${times[i]}`);
  assert.ok(b.stats.chunksBaked > a.stats.chunksBaked, 'chunks were rebuilt');
  // the forward grid is E2's: the first chunks are the samples bakeEphemeris gives with the same step and spacing
  const ref = bakeEphemeris(sys, { t0: 0, t1: 2 * a.span, h: 360, sampleDt: 1800 });
  const tb = a.table(a.span + 1);
  for (let k = 0; k < tb.count; k++) {
    for (let q = 0; q < 3 * tb.n; q++) assert.equal(tb.pos[k * 3 * tb.n + q], ref.pos[(48 + k) * 3 * tb.n + q]);
  }
});

test('n-body ephemeris: the provider contract (Vector3 out, parent-relative = difference of global)', () => {
  const e = new NBodyEphemeris(SYSTEM, { sys: systemFromGame(SYSTEM, 0), chunkSamples: 48 });
  const pell = SYSTEM.byId.pell, verda = SYSTEM.home;
  const t = 12345.6;
  assert.ok(e.posAt(pell, t) instanceof Vector3);
  assert.ok(e.globalVelAt(pell, t) instanceof Vector3);
  assert.deepEqual(arr(e.posAt(SYSTEM.star, t)), [0, 0, 0]);
  const rel = e.posAt(pell, t), g = e.globalPosAt(pell, t).sub(e.globalPosAt(verda, t));
  // global positions are 1.4e10 m: their difference carries ~ 2 ulp(1.4e10) = 4e-6 m of rounding
  assert.ok(rel.distanceTo(g) < 1e-5, `${rel.distanceTo(g)}`);
  // C1: Pell keeps its table orbit's size, so it stays within a few km of its conic radius (period differs 0.89 %)
  assert.ok(Math.abs(rel.length() - pell.orbit.posAt(t).length()) < 5e3);
  // the barycentre stays at the origin and is not the star
  assert.ok(e.globalPosAt(SYSTEM.star, t).length() > 1e3);
});

// ------------------------------------------------------------------------------------------ A2: gravity
test('tidal pull: zero in a one-body system, equal to the direct sum elsewhere', () => {
  const S = buildSystem({ star: 'lamp', bodies: [LAMP] });
  const e = new NBodyEphemeris(S, { chunkSamples: 24 });
  const g = new NBodyGravity(e);
  assert.equal(g.perturbs, true);
  assert.deepEqual(arr(g.perturbation(S.star, new Vector3(3e9, 1e8, -2e9), 5e4)), [0, 0, 0]);
  assert.equal(g.centralFactor(S.star, 2e9), CENTRAL_GRAVITY.centralFactor(S.star, 2e9));

  // stock system: the tidal sum against a direct sum over global positions (barycentric, so ~1e-5 m of rounding
  // in each relative position; the tide itself is ~1e-5 m/s^2 here, its rounding ~1e-15 m/s^2)
  inNBody(() => {
    const G = SYSTEM.gravity, E = SYSTEM.ephemeris, verda = SYSTEM.home, t = 7777.7;
    const pos = new Vector3(9e5, 2e5, -3e5);
    const a = G.perturbation(verda, pos, t);
    const cv = E.globalPosAt(verda, t);
    const want = new Vector3();
    for (const b of SYSTEM.bodies) {
      if (b === verda) continue;
      const rk = E.globalPosAt(b, t).sub(cv), d = rk.clone().sub(pos);
      want.addScaledVector(d, b.gm / d.length() ** 3).addScaledVector(rk, -b.gm / rk.length() ** 3);
    }
    assert.ok(a.distanceTo(want) < 1e-12 * 1 + 1e-6 * want.length(), `${a.toArray()} vs ${want.toArray()}`);
    assert.ok(a.length() > 1e-6 && a.length() < 1e-4, `tide at Verda ${a.length()}`);
  });
});

test('Kepler drift agrees with orbit.js on ellipses and hyperbolas, forwards and back', () => {
  const mu = 3.9e12;
  for (const el of [{ a: 9e5, e: 0.3, i: 10, lan: 20, argp: 30, M0: 1 }, { a: 7e5, e: 0.001, i: 50, lan: 0, argp: 0, M0: 2 },
    { a: -9e5, e: 1.8, i: 10, lan: 20, argp: 30, M0: -1 }, { a: 2e7, e: 0.97, i: 5, lan: 5, argp: 5, M0: 0.1 }]) {
    const o = Orbit.fromElements(el, mu, 0);
    for (const dt of [0.5, 60, 1234.5, -800, 3e4]) {
      const s0 = o.stateAt(0), s1 = o.stateAt(dt);
      const s = new Float64Array([...arr(s0.r), ...arr(s0.v)]);
      keplerDrift(mu, s, 0, dt);
      const R = s1.r.length();
      // both are closed forms: agreement to ~1e-13 of the radius (orbit.js's own round-off of its anomaly solve)
      assert.ok(d3(s, arr(s1.r)) < 1e-12 * R + 1e-9, `e ${el.e} dt ${dt}: ${d3(s, arr(s1.r))}`);
    }
  }
});

// ------------------------------------------------------------------------------------------ A3: rails
test('rails with no other body are the conic, to round-off', () => {
  const S = buildSystem({ star: 'lamp', bodies: [LAMP] });
  const { trajectory } = providersFor(S);
  const o = Orbit.fromElements({ a: 1e9, e: 0.3, i: 7, lan: 20, argp: 40, M0: 0.3 }, S.star.gm, 1000);
  const { r, v } = o.stateAt(1000);
  const ves = particle(S.star, r, v, 1000);
  trajectory.enter(ves, 1000);
  const P = new Vector3(), V = new Vector3();
  let worst = 0;
  for (let k = 1; k <= 20; k++) {
    const t = 1000 + k * o.period * 0.999;
    trajectory.stateAt(ves, t, P, V);
    worst = Math.max(worst, P.distanceTo(o.posAt(t)) / o.a);
  }
  // 20 orbits = 320 steps of 7 drifts (16 steps per orbit with nothing perturbing): rounding of ~1e-16 per drift,
  // sheared along the track. Measured 3.1e-12 a (3 mm on a = 1e9 m).
  assert.ok(worst < 3e-11, `worst ${worst}`);
});

test('rails: the same path whatever the warp rate or call pattern, to the bit (World, 3 chunkings)', () => {
  inNBody(() => {
    const verda = SYSTEM.home;
    const fly = (rate, dt, steps) => {
      const w = new World({ ut: 5000 });
      const r = 2.5e6, vc = Math.sqrt(verda.gm / r);
      const a = w.spawn(capsule(), { crew: ['Ada'], pos: new Vector3(r, 0, 0), vel: new Vector3(0, 300, -vc) });
      const b = w.spawn(capsule(), { crew: ['Bo'], ...towardPell(w.ut), makeActive: false });
      const soi = [];
      w.on('soi', d => soi.push(d.vessel.id + d.to.id));
      w.setWarp(rate);
      for (let i = 0; i < steps; i++) { w.step(dt); if (w.warpIndex !== rate) w.setWarp(rate); }
      return { w, a, b, soi };
    };
    const A = fly(10, 0.05, 40), B = fly(9, 0.1, 200), C = fly(10, 0.2, 10);
    for (const X of [B, C]) {
      assert.equal(X.w.ut, A.w.ut);
      assert.ok(same(X.a.pos, A.a.pos) && same(X.a.vel, A.a.vel), 'active vessel');
      assert.ok(same(X.b.pos, A.b.pos) && same(X.b.vel, A.b.vel), 'background vessel');
      assert.equal(X.b.body, A.b.body);
    }
    assert.ok(A.a.onRails && A.b.onRails);
    assert.deepEqual(A.soi, ['2pell', '2verda', '2pell', '2verda'], 'the background vessel passes through Pell\'s SOI twice');
    for (const X of [B, C]) assert.deepEqual(X.soi, A.soi);
    // A5: the orbit on rails is the osculating orbit of the state handed out
    const o = A.a.orbit;
    assert.equal(o.t0, A.w.ut);
    assert.ok(o.posAt(A.w.ut).distanceTo(A.a.pos) < 1e-6);
  });
});

test('rails: stateAt between nodes is a partial step from the node before (any order of calls)', () => {
  inNBody(() => {
    const T = SYSTEM.trajectory, verda = SYSTEM.home;
    const r = 1.1e6, vc = Math.sqrt(verda.gm / r) * 1.05;
    const pos = new Vector3(r, 0, 0), vel = new Vector3(0, 400, -vc);
    const ts = [], N = 40;
    for (let k = 0; k < N; k++) ts.push(3000 + 731.37 * k + (k % 3) * 0.125);
    const run = order => {
      const ves = particle(verda, pos, vel, 3000);
      T.enter(ves, 3000);
      const out = new Map(), P = new Vector3(), V = new Vector3();
      for (const i of order) { T.stateAt(ves, ts[i], P, V); out.set(i, [...arr(P), ...arr(V)]); }
      return out;
    };
    const fwd = run(ts.map((t, i) => i));
    const shuffled = ts.map((t, i) => (i * 17) % N);
    const back = run(shuffled.reverse());
    for (let i = 0; i < N; i++) assert.deepEqual(back.get(i), fwd.get(i));
    // propagate() is the same stepper: started at the same time and state it ends on the same bits
    const pr = propagate(verda, pos, vel, 3000, ts[N - 1]);
    assert.deepEqual([...arr(pr.pos), ...arr(pr.vel)], fwd.get(N - 1));
  });
});

test('rails: memory stays bounded; dropped blocks of nodes are recomputed to the same bits', () => {
  inNBody(() => {
    const T = SYSTEM.trajectory, verda = SYSTEM.home;
    const r = 7.3e5, vc = Math.sqrt(verda.gm / r);
    const ves = particle(verda, new Vector3(r, 0, 0), new Vector3(0, 100, -vc), 1000);
    const P = T.enter(ves, 1000);
    const pos = new Vector3(), vel = new Vector3();
    const times = [];
    for (let k = 0; k < 25; k++) times.push(1000 + k * 1.0e5 + 333.3);
    const fwd = times.map(t => { T.stateAt(ves, t, pos, vel); return [...arr(pos), ...arr(vel)]; });
    // ~20,000 nodes of 124 s: far more than the 24 blocks of 256 that are kept
    assert.ok(P.nodes > 19000 && P.blocks.size <= 24, `${P.nodes} nodes, ${P.blocks.size} blocks`);
    const back = times.slice().reverse().map(t => Array.from(P.stateAt(t, new Float64Array(6)))).reverse();
    assert.deepEqual(back, fwd);
    assert.ok(P.blocks.size <= 24);
  });
});

test('rails agree with an independent n-body integration of the vessel (low, high and eccentric orbits)', () => {
  inNBody(() => {
    const E = SYSTEM.ephemeris, T0 = 18000;
    const ref = (body, s, D, h) => {
      // whole system plus the vessel as a massless particle, barycentric, yoshida6 at a small step
      const tb = E.table(T0), k = Math.round((T0 - tb.t0) / tb.dt), n = E.n;
      const st = new Float64Array(6 * n);
      for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) { st[6 * i + q] = tb.pos[(k * n + i) * 3 + q]; st[6 * i + 3 + q] = tb.vel[(k * n + i) * 3 + q]; }
      const nb = new NBody(E.gms, st, T0), c = E.index(body);
      const j = nb.addParticle(s.map((x, q) => st[6 * c + q] + x));
      nb.advance(T0 + D, h);
      return [0, 1, 2].map(q => nb.state[6 * j + q] - nb.state[6 * c + q]);
    };
    for (const [body, el, norb, tol] of [
      [SYSTEM.home, { a: 7.2e5, e: 0.001, i: 20, lan: 10, argp: 0, M0: 0 }, 10, 0.05],
      [SYSTEM.byId.pell, { a: 1.1e6, e: 0.2, i: 30, lan: 0, argp: 0, M0: 0 }, 2, 0.05],
      [SYSTEM.home, { a: 6e6, e: 0.6, i: 15, lan: 40, argp: 30, M0: 3 }, 2, 0.05],
    ]) {
      const o = Orbit.fromElements(el, body.gm, 0), { r, v } = o.stateAt(0);
      const D = norb * o.period;
      const want = ref(body, [...arr(r), ...arr(v)], D, o.period / 2000);   // its own error: 1e-5 to 3e-4 m
      const got = propagate(body, r, v, T0, T0 + D);
      assert.equal(got.endType, null);
      // measured: 1.9e-4 m (low Verda orbit, 10 orbits: about the ephemeris read-back floor), 2.9e-4 m (Pell at half
      // its SOI, eps 0.08: 73 steps per orbit), 1.1e-4 m (Verda, e 0.6, reaching towards Pell). Bound 0.05 m.
      assert.ok(d3(arr(got.pos), want) < tol, `${body.id}: ${d3(arr(got.pos), want)} m`);
    }
  });
});

test('rails through a low periapsis of a very eccentric orbit agree with a fine-step integration (and keep A3, A6)', () => {
  // The first hours of every transfer burned from low orbit. The fixed step of such an orbit is set from its period
  // (H ~ 750 s at e 0.9, 2,200 s at e 0.97) but the periapsis passage lasts ~ sqrt(rp^3 / mu) = 334 s; before the
  // steps were cut near periapsis (RailsPath._halvings) the rails were off by 1.2 m (e 0.9) and 6.8 m (e 0.97) at
  // 1,200 s and by 358 m at 7,200 s (e 0.97), against 0.5 m + 1 % of the n-body part of the motion (group 16).
  inNBody(() => {
    const E = SYSTEM.ephemeris, verda = SYSTEM.home, T0 = 5400, rp = verda.radius + 120e3;   // T0 on an ephemeris sample
    const ref = (s, D) => {
      // the whole system plus the vessel as a massless particle, barycentric, yoshida6 at 1 s (334 steps per
      // periapsis time scale: its own error is far below the bound)
      const tb = E.table(T0), k = Math.round((T0 - tb.t0) / tb.dt), n = E.n;
      const st = new Float64Array(6 * n);
      for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) { st[6 * i + q] = tb.pos[(k * n + i) * 3 + q]; st[6 * i + 3 + q] = tb.vel[(k * n + i) * 3 + q]; }
      const nb = new NBody(E.gms, st, T0), c = E.index(verda);
      const j = nb.addParticle(s.map((x, q) => st[6 * c + q] + x));
      nb.advance(T0 + D, 1);
      return [0, 1, 2, 3, 4, 5].map(q => nb.state[6 * j + q] - nb.state[6 * c + q]);
    };
    for (const e of [0.9, 0.97]) {
      const pos = new Vector3(rp, 0, 0), vel = new Vector3(0, 0, -Math.sqrt(verda.gm * (1 + e) / rp));
      for (const D of [1200, 7200]) {
        const want = ref([...arr(pos), ...arr(vel)], D);
        const got = propagate(verda, pos, vel, T0, T0 + D);
        assert.equal(got.endType, null);
        // measured after the fix: 1.1e-3 m (e 0.9) and 1.6e-4 m (e 0.97) at 1,200 s, 1.3e-2 and 1.9e-3 m at 7,200 s;
        // velocity 2.5e-6 m/s at most (before: 1.2, 5.0, 6.8, 355 m and up to 0.065 m/s). This reference vs itself at
        // 0.5 s: 3e-6 m.
        const dr = d3(arr(got.pos), want), dv = d3(arr(got.vel), want.slice(3));
        assert.ok(dr < 0.05, `e ${e}, ${D} s: ${dr} m`);
        assert.ok(dv < 1e-4, `e ${e}, ${D} s: ${dv} m/s`);
      }
      // the steps around periapsis are cut, decided from the node alone: any order of reads gives the same bits,
      // and propagate() (the same stepper) ends on them too
      const T = SYSTEM.trajectory;
      const ts = [];
      for (let k = 0; k < 30; k++) ts.push(T0 + 13.7 * k * k + (k % 4) * 0.375);   // to 11,500 s (before any SOI change)
      const run = order => {
        const ves = particle(verda, pos, vel, T0);
        const P = T.enter(ves, T0);
        const out = new Map(), p = new Vector3(), v = new Vector3();
        for (const i of order) { T.stateAt(ves, ts[i], p, v); out.set(i, [...arr(p), ...arr(v)]); }
        return { out, P };
      };
      const fwd = run(ts.map((t, i) => i)), back = run(ts.map((t, i) => (i * 7) % 30).reverse());
      for (let i = 0; i < 30; i++) assert.deepEqual(back.out.get(i), fwd.out.get(i));
      assert.ok(fwd.P.fixed && fwd.P._halvings(fwd.P.s0, T0) >= 2, 'the first step (through periapsis) is cut');
      const pr = propagate(verda, pos, vel, T0, ts[29]);
      assert.deepEqual([...arr(pr.pos), ...arr(pr.vel)], fwd.out.get(29));
    }
    // a save taken on such a path 1,300 s before periapsis resumes on the same bits through the periapsis (A6)
    const w = new World({ ut: T0 });
    const a = w.spawn(capsule(), { crew: ['Ada'], pos: new Vector3(2.5e6, 0, 0), vel: new Vector3(0, 300, -Math.sqrt(verda.gm / 2.5e6)) });
    const s = [rp, 0, 0, 0, 0, -Math.sqrt(verda.gm * 1.95 / rp)];
    keplerDrift(verda.gm, s, 0, -1500);
    const b = w.spawn(capsule(), { crew: ['Bo'], pos: new Vector3(s[0], s[1], s[2]), vel: new Vector3(s[3], s[4], s[5]), makeActive: false });
    w.setWarp(7);
    for (let i = 0; i < 40; i++) w.step(0.05);
    const json = JSON.stringify(w.toJSON());
    setGravityMode(SYSTEM, 'conic');
    const w2 = World.fromJSON(json), b2 = w2.getVessel(b.id);
    w.setWarp(8); w2.setWarp(8);
    for (let i = 0; i < 30; i++) { w.step(0.05); w2.step(0.05); }
    assert.equal(w2.ut, w.ut);
    assert.ok(w.ut > T0 + 1600 && b.onRails && !b.dead, `past periapsis on rails (ut ${w.ut})`);
    assert.ok(same(b2.pos, b.pos) && same(b2.vel, b.vel), 'eccentric background vessel resumed on the same path');
    assert.ok(same(w2.getVessel(a.id).pos, a.pos));
  });
});

test('restricted three-body: the Jacobi constant holds on rails (circular star-planet pair)', () => {
  const S = buildSystem({ star: 'lamp', bodies: [LAMP, CLOD] });
  const { ephemeris: E, trajectory: T } = providersFor(S);
  const clod = S.byId.clod, lamp = S.star;
  // a vessel well inside the planet's SOI (4.8e6 m), where the star's tide is 3e-4 of the planet's pull
  const o = Orbit.fromElements({ a: 1.2e6, e: 0.1, i: 25, lan: 30, argp: 10, M0: 0 }, clod.gm, 0);
  const { r, v } = o.stateAt(0);
  const ves = particle(clod, r, v, 0);
  T.enter(ves, 0);
  const jacobi = t => {
    const P = new Vector3(), V = new Vector3();
    T.stateAt(ves, t, P, V);
    const cP = E.globalPosAt(clod, t), cV = E.globalVelAt(clod, t), sP = E.globalPosAt(lamp, t);
    const rr = cP.clone().add(P), vv = cV.clone().add(V);
    const rel = E.relPos(E.index(clod), E.index(lamp), t), relV = E.relVel(E.index(clod), E.index(lamp), t);
    const w = new Vector3().crossVectors(rel, relV).multiplyScalar(1 / rel.lengthSq());   // the pair's angular velocity
    return 0.5 * vv.lengthSq() - lamp.gm / rr.distanceTo(sP) - clod.gm / P.length() - w.dot(new Vector3().crossVectors(rr, vv));
  };
  const J0 = jacobi(0);
  let worst = 0;
  for (let k = 1; k <= 40; k++) worst = Math.max(worst, Math.abs(jacobi(k * o.period * 1.37) - J0) / Math.abs(J0));
  // J ~ 5e7 m^2/s^2 from barycentric terms of 1e10 m and 1e4 m/s: rounding alone is up to ~1e-11 relative. Measured 2e-14.
  assert.ok(worst < 1e-9, `worst relative change ${worst}`);
});

// ------------------------------------------------------------------------------------------ A4: boundaries
test('SOI crossing: position and velocity continuous in the global frame; events to well under 1 ms', () => {
  inNBody(() => {
    const E = SYSTEM.ephemeris, T = SYSTEM.trajectory, verda = SYSTEM.home;
    const st = towardPell(5000);
    const ves = particle(verda, st.pos, st.vel, 5000);
    T.enter(ves, 5000);
    let crossings = 0;
    for (let guard = 0; guard < 6; guard++) {
      const p = T.predict(ves, ves._nb.t0);
      if (!p.endType) { assert.ok(p.validUntil > ves._nb.t0); break; }
      if (p.endType !== 'exit' && p.endType !== 'enter') break;
      const P = ves._nb, from = ves.body;
      const before = P.stateAt(p.tEnd, new Float64Array(6));
      const nx = T.crossing(ves, p);
      ves.body = nx.body;
      // the boundary is where the event says, to the bisection's 1e-5 s (speed ~1 km/s: ~1 cm; measured 3 mm at most)
      const child = p.endType === 'enter' ? nx.body : from;
      const dist = p.endType === 'enter' ? nx.pos.length() : Math.hypot(before[0], before[1], before[2]);
      assert.ok(Math.abs(dist - child.soi) < 0.05, `${p.endType} ${child.id}: ${dist - child.soi} m`);
      // the same point in space before and after: global = body's global + local (rounding of 1e10-m numbers)
      const gB = E.globalPosAt(from, p.tEnd).add(new Vector3(before[0], before[1], before[2]));
      const gA = E.globalPosAt(nx.body, p.tEnd).add(nx.pos);
      const vB = E.globalVelAt(from, p.tEnd).add(new Vector3(before[3], before[4], before[5]));
      const vA = E.globalVelAt(nx.body, p.tEnd).add(nx.vel);
      assert.ok(gA.distanceTo(gB) < 1e-4, `position jump ${gA.distanceTo(gB)} m`);
      assert.ok(vA.distanceTo(vB) < 1e-9, `velocity jump ${vA.distanceTo(vB)} m/s`);
      // and the path goes on smoothly: 1 s later, the new frame's state is within (a g-step of) the old one's
      const s1 = ves._nb.stateAt(p.tEnd + 1, new Float64Array(6));
      const g1 = E.globalPosAt(nx.body, p.tEnd + 1).add(new Vector3(s1[0], s1[1], s1[2]));
      assert.ok(g1.distanceTo(gB.clone().addScaledVector(vB, 1)) < 0.1);
      crossings++;
    }
    assert.ok(crossings >= 2, `crossings ${crossings}`);
  });
});

test('atmosphere entry and impact are found on the integrated path', () => {
  inNBody(() => {
    const T = SYSTEM.trajectory, verda = SYSTEM.home, pell = SYSTEM.byId.pell;
    // a Verda orbit with periapsis 30 km inside the atmosphere
    const top = verda.radius + verda.atmo.height;
    const o = Orbit.fromElements({ a: (top - 30e3 + 3e6) / 2, e: (3e6 - top + 30e3) / (3e6 + top - 30e3), i: 5, lan: 0, argp: 0, M0: 3 }, verda.gm, 0);
    const s = o.stateAt(0);
    const v1 = particle(verda, s.r, s.v, 1000);
    T.enter(v1, 1000);
    const p1 = T.predict(v1, 1000);
    assert.equal(p1.endType, 'atmo');
    const P = new Vector3(), V = new Vector3();
    T.stateAt(v1, p1.tEnd, P, V);
    assert.ok(P.length() <= top && top - P.length() < 0.05, `${top - P.length()}`);
    assert.ok(P.dot(V) < 0, 'inbound');
    // an airless moon: impact
    const q = Orbit.fromElements({ a: 4e5, e: 0.7, i: 0, lan: 0, argp: 0, M0: 2.5 }, pell.gm, 0).stateAt(0);
    const v2 = particle(pell, q.r, q.v, 2000);
    T.enter(v2, 2000);
    const p2 = T.predict(v2, 2000);
    assert.equal(p2.endType, 'impact');
    T.stateAt(v2, p2.tEnd, P, V);
    assert.ok(P.length() <= pell.radius && pell.radius - P.length() < 0.05);
    // propagate stops at the same event
    const pr = propagate(pell, q.r, q.v, 2000, 2000 + 1e6);
    assert.equal(pr.endType, 'impact');
    assert.equal(pr.t, p2.tEnd);
  });
});

test('path(): the map path is the rails integration, across SOI changes, thinned to maxPoints', () => {
  inNBody(() => {
    const T = SYSTEM.trajectory, verda = SYSTEM.home;
    const st = towardPell(5000);
    const ves = particle(verda, st.pos, st.vel, 5000);
    T.enter(ves, 5000);
    const pts = T.path(ves, 5000, 5000 + 3e5, 500);
    assert.ok(pts.length <= 500 && pts.length > 100, `${pts.length}`);
    const seq = pts.map(p => p.body.id).filter((id, i, a) => i === 0 || a[i - 1] !== id);
    assert.deepEqual(seq, ['verda', 'pell', 'verda', 'pell', 'verda']);
    for (let i = 1; i < pts.length; i++) assert.ok(pts[i].t >= pts[i - 1].t);
    // every point is what the rails give at that time (same integration)
    const probe = new Vector3(), pv = new Vector3();
    const twin = particle(verda, ves.pos, ves.vel, 5000);
    T.enter(twin, 5000);
    const W = new World({ ut: 5000 });
    for (const p of pts.filter((x, i) => i % 37 === 0)) {
      while (twin.body !== p.body) {
        const pr = T.predict(twin, twin._nb.t0);
        const nx = T.crossing(twin, pr);
        twin.body = nx.body;
      }
      T.stateAt(twin, p.t, probe, pv);
      assert.ok(same(probe, p.pos) && same(pv, p.vel), `t ${p.t}`);
    }
    assert.ok(W);
  });
});

// ------------------------------------------------------------------------------------------ physics with the tide
test('physics (20 ms kick-drift-kick with the tidal term) follows the rails path', () => {
  inNBody(() => {
    const verda = SYSTEM.home;
    const r = 9e5, vc = Math.sqrt(verda.gm / r);
    const w = new World({ ut: 4000 });
    const a = w.spawn(capsule(), { crew: ['Ada'], pos: new Vector3(r, 0, 0), vel: new Vector3(0, 200, -vc) });
    const pr = propagate(verda, a.pos, a.vel, 4000, 4600);
    for (let i = 0; i < 30000; i++) w.step(0.02);
    assert.ok(Math.abs(w.ut - 4600) < 1e-6);
    // KDK at 20 ms on a 2,900 s orbit: phase error ~ (omega dt)^2 / 24 per radian, millimetres over 600 s (measured 0.4 mm)
    assert.ok(a.pos.distanceTo(pr.pos) < 0.5, `${a.pos.distanceTo(pr.pos)} m`);
    // and without the tide the two would differ by more: the tide is felt
    const conic = Orbit.fromState(new Vector3(r, 0, 0), new Vector3(0, 200, -vc), verda.gm, 4000).posAt(4600);
    assert.ok(conic.distanceTo(pr.pos) > 2 * a.pos.distanceTo(pr.pos));
  });
});

// ------------------------------------------------------------------------------------------ A6: modes and saves
test('gravity mode: switch swaps providers, Body ephemeris and World trajectory; conic restores exactly', () => {
  const pell = SYSTEM.byId.pell;
  const before = arr(pell.posAt(54321)), rot = pell.rotationAngle(9e6);
  assert.equal(gravityMode(SYSTEM), 'conic');
  assert.equal(new World().trajectory, CONIC_TRAJECTORY);
  const w = new World();
  inNBody(() => {
    assert.equal(gravityMode(SYSTEM), 'nbody');
    assert.ok(SYSTEM.ephemeris instanceof NBodyEphemeris && SYSTEM.gravity instanceof NBodyGravity);
    for (const b of SYSTEM.bodies) assert.equal(b.ephemeris, SYSTEM.ephemeris);
    assert.ok(new World().trajectory instanceof NBodyTrajectory);
    setGravityMode(SYSTEM, 'nbody', { world: w });
    assert.equal(w.trajectory, SYSTEM.trajectory);
    assert.notDeepEqual(arr(pell.posAt(54321)), before);
    // a tidally locked moon turns with its C1 period, so it keeps facing its planet
    assert.ok(Math.abs(pell.rotPeriod - pell.orbit.period * Math.sqrt(SYSTEM.home.gm / (SYSTEM.home.gm + pell.gm))) < 1e-6 * pell.rotPeriod);
    setGravityMode(SYSTEM, 'conic', { world: w });
    assert.equal(w.trajectory, CONIC_TRAJECTORY);
    setGravityMode(SYSTEM, 'nbody');
  });
  assert.equal(SYSTEM.ephemeris, CONIC_EPHEMERIS);
  assert.equal(SYSTEM.gravity, CENTRAL_GRAVITY);
  for (const b of SYSTEM.bodies) assert.equal(b.ephemeris, CONIC_EPHEMERIS);
  assert.equal(SYSTEM.trajectory, undefined);
  assert.deepEqual(arr(pell.posAt(54321)), before);
  assert.equal(pell.rotationAngle(9e6), rot);
  assert.throws(() => setGravityMode(SYSTEM, 'newtonian'));
});

test('saves: the mode is stored and restored, rails resume on the same bits, old saves load as conic', () => {
  inNBody(() => {
    const verda = SYSTEM.home;
    const w = new World({ ut: 5000 });
    const r = 2.5e6, vc = Math.sqrt(verda.gm / r);
    const a = w.spawn(capsule(), { crew: ['Ada'], pos: new Vector3(r, 0, 0), vel: new Vector3(0, 300, -vc) });
    w.setWarp(10);
    for (let i = 0; i < 70; i++) w.step(0.05);
    const json = JSON.stringify(w.toJSON());
    const o = JSON.parse(json);
    assert.equal(o.gravity, 'nbody');
    assert.ok(o.nbody && o.nbody.rails[a.id], 'the rails path is saved');
    assert.ok(o.nbody.rails[a.id].cp.b >= 1, 'resumed from a checkpoint past the first block');
    assert.ok(o.nbody.ephemeris.b >= 0 && o.nbody.ephemeris.b * SYSTEM.ephemeris.span <= w.ut);
    // load while in conic mode: the save switches the system to n-body
    setGravityMode(SYSTEM, 'conic');
    const w2 = World.fromJSON(json);
    assert.equal(gravityMode(SYSTEM), 'nbody');
    assert.ok(w2.trajectory instanceof NBodyTrajectory);
    const a2 = w2.getVessel(a.id);
    w.setWarp(10); w2.setWarp(10);
    for (let i = 0; i < 20; i++) { w.step(0.05); w2.step(0.05); }
    assert.equal(w2.ut, w.ut);
    assert.ok(same(a2.pos, a.pos) && same(a2.vel, a.vel), 'resumed on the same path');
    // a save from before the mode existed (no `gravity`) is patched conics
    delete o.gravity; delete o.nbody;
    const w3 = World.fromJSON(o);
    assert.equal(gravityMode(SYSTEM), 'conic');
    assert.equal(w3.trajectory, CONIC_TRAJECTORY);
    assert.equal(SYSTEM.ephemeris, CONIC_EPHEMERIS);
    assert.equal(new World().toJSON().gravity, 'conic');
  });
});

test('saves: a saved ephemeris checkpoint gives the same bits with no integration from t = 0', () => {
  const sys = systemFromGame(SYSTEM, 0);
  const a = new NBodyEphemeris(SYSTEM, { sys, chunkSamples: 24 });
  const t = 40.3 * a.span + 77.7;
  const want = arr(a.posAt(SYSTEM.byId.brim, t));
  const cp = JSON.parse(JSON.stringify(a.checkpointFor(t)));
  assert.equal(cp.b, 40);
  const b = new NBodyEphemeris(SYSTEM, { sys, chunkSamples: 24 });
  assert.ok(b.addCheckpoint(cp));
  assert.deepEqual(arr(b.posAt(SYSTEM.byId.brim, t)), want);
  assert.equal(b.stats.steps, 24 * 5, 'one chunk integrated, from the checkpoint');
  assert.equal(b.addCheckpoint({ ...cp, n: 3 }), false);
});

test('conic mode is untouched: a warp with SOI crossings is the same after a round trip through n-body', () => {
  const pell = SYSTEM.byId.pell;
  const fly = () => {
    const w = new World({ ut: 5000 });
    const pp = pell.posAt(w.ut), pv = pell.velAt(w.ut), out = pp.clone().normalize();
    const vel = pv.clone().addScaledVector(out, 400).add(new Vector3().crossVectors(Y, out).multiplyScalar(250));
    const a = w.spawn(capsule(), { crew: ['Ada'], pos: pp.clone().addScaledVector(out, -(pell.soi + 400000)), vel });
    w.setWarp(8);
    for (let i = 0; i < 3000; i++) { w.step(0.1); if (w.warpIndex === 0) w.setWarp(8); }
    return [w.ut, a.body.id, ...arr(a.pos), ...arr(a.vel)];
  };
  const first = fly();
  inNBody(() => fly());
  assert.deepEqual(fly(), first);
});
