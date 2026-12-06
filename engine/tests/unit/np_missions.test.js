// The Noah Protocol lifts (NP_SCENARIOS in js/core/scenarios.js): each one is built headlessly and flown to its
// goal with the game's own guidance programs, the same ones the flight page's assist buttons start.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as AP from '../../js/core/autopilot.js';
import * as S from '../../js/core/scenarios.js';

function fly(g, w, ctl, opts = {}) {
  const c = AP.fly(w, ctl, { ...opts, onStep: () => { S.checkScenario(g.career, w); } });
  S.checkScenario(g.career, w);
  return c;
}
const logOf = c => c.log.map(l => l.msg).join('; ');
const ship = w => w.vessels.find(x => x.name === S.NP_SHIP);

test('np: the three lifts exist and stay off the scenario picker', () => {
  assert.deepEqual(S.NP_SCENARIOS.map(s => s.id), ['np-dock', 'np-rendezvous', 'np-lift']);
  for (const s of S.NP_SCENARIOS) { assert.ok(S.scenarioDef(s.id)); assert.ok(!S.SCENARIOS.some(x => x.id === s.id)); }
});

test('np: Final approach docks from 120 m', () => {
  const g = S.buildScenario('np-dock'), w = g.world, v = g.vessel;
  assert.equal(v.name, S.NP_LIFTER);
  const d = v.pos.distanceTo(ship(w).pos);
  assert.ok(d > 100 && d < 140, d.toFixed(0) + ' m apart');
  const dock = fly(g, w, AP.dockingApproach(w, v, ship(w)), { maxSim: 2400, physWarp: 1 });
  assert.ok(dock.done && !dock.failed, logOf(dock));
  assert.ok(g.career.scenario.complete);
});

test('np: The chase meets the ship from a lower orbit and docks', () => {
  const g = S.buildScenario('np-rendezvous'), w = g.world, v = g.vessel, t0 = w.ut;
  const rdv = fly(g, w, AP.rendezvous(w, v, ship(w)), { maxSim: 1e5 });
  assert.ok(rdv.done && !rdv.failed, logOf(rdv));
  assert.ok(w.ut - t0 < 4 * 3600, 'meeting takes ' + ((w.ut - t0) / 60).toFixed(0) + ' min of flight time');
  const dock = fly(g, w, AP.dockingApproach(w, v, ship(w)), { maxSim: 2400, physWarp: 1 });
  assert.ok(dock.done && !dock.failed, logOf(dock));
  assert.ok(g.career.scenario.complete);
});

test('np: The whole lift launches, meets the ship and docks', () => {
  const g = S.buildScenario('np-lift'), w = g.world, v = g.vessel;
  const asc = fly(g, w, AP.ascentProgram(w, { targetAlt: 100000 }), { maxSim: 3000 });
  assert.ok(asc.done && !asc.failed, logOf(asc));
  const rdv = fly(g, w, AP.rendezvous(w, v, ship(w)), { maxSim: 1e5 });
  assert.ok(rdv.done && !rdv.failed, logOf(rdv));
  const dock = fly(g, w, AP.dockingApproach(w, v, ship(w)), { maxSim: 2400, physWarp: 1 });
  assert.ok(dock.done && !dock.failed, logOf(dock));
  assert.ok(g.career.scenario.complete);
});
