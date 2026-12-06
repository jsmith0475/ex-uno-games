// The orbital maths the game stands on: real Sun and Moon, a turning Earth, orbits that hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { systemAt, relPos, I_SUN, I_MOON, dateToT } from '../../js/physics/solar.js';
import { R_EARTH, GM_EARTH, gravityAt, latLonOf, siteDir, poleDir, fixedDir } from '../../js/physics/earth.js';
import { elements, circularSpeed } from '../../js/physics/orbit.js';
import { len, dot, norm, cross, scale, add } from '../../js/physics/vec.js';
import { World, makeEntity, DT } from '../../js/sim/world.js';
import { SPECS } from '../../js/sim/specs.js';

const DATE = '2095-03-14T10:52:00';

test('Sun and Moon sit at real distances on the mission date', () => {
  const nb = systemAt(DATE, 300);
  const sun = len(relPos(nb, I_SUN)), moon = len(relPos(nb, I_MOON));
  assert.ok(sun > 1.47e11 && sun < 1.53e11, `Sun at ${sun}`);
  assert.ok(moon > 3.56e8 && moon < 4.07e8, `Moon at ${moon}`);
});

test('in mid March the Sun stands close to the equator', () => {
  const nb = systemAt(DATE, 300);
  const decl = Math.asin(dot(norm(relPos(nb, I_SUN)), poleDir())) * 180 / Math.PI;
  assert.ok(Math.abs(decl) < 6, `declination ${decl}`);
});

test('a place on the ground goes round once a sidereal day and reads back its own latitude and longitude', () => {
  const t = dateToT(DATE);
  const p = scale(siteDir(35.2, -75.5, t), R_EARTH);
  const ll = latLonOf(p, t);
  assert.ok(Math.abs(ll.lat - 35.2) < 1e-6 && Math.abs(ll.lon + 75.5) < 1e-6, JSON.stringify(ll));
  const later = siteDir(35.2, -75.5, t + 86164.0905);
  assert.ok(dot(later, siteDir(35.2, -75.5, t)) > 0.999999);
  assert.ok(Math.abs(len(fixedDir(10, 20)) - 1) < 1e-12);
});

test('gravity at 420 km is Earth gravity with a small pull from Moon and Sun', () => {
  const nb = systemAt(DATE, 300);
  const r = [R_EARTH + 420e3, 0, 0];
  const g = gravityAt(r, relPos(nb, I_MOON), relPos(nb, I_SUN));
  const want = GM_EARTH / (r[0] * r[0]);
  assert.ok(Math.abs(len(g) - want) < 1e-4, `${len(g)} vs ${want}`);
  assert.ok(Math.abs(len(g) - want) > 0, 'third bodies do something');
});

test('a coasting ship keeps its orbit for ten minutes', () => {
  const w = new World(DATE);
  const r = R_EARTH + 420e3, up = norm([1, 0.3, 0.2]), along = norm(cross([0, 1, 0], up));
  const e = makeEntity(SPECS.carrier, { id: 'c', pos: scale(up, r), vel: scale(along, circularSpeed(r)) });
  w.entities.push(e);
  const a0 = elements(e.pos, e.vel).a;
  for (let k = 0; k < 60 * 600; k++) w.step(DT);
  const el = elements(e.pos, e.vel);
  assert.ok(Math.abs(el.a - a0) < 50, `semi-major axis moved ${el.a - a0} m`);
  assert.ok(Math.abs(len(e.pos) - r) < 2000, `radius moved ${len(e.pos) - r} m`);
  assert.ok(el.e < 1e-3);
  assert.ok(Math.abs(el.period - 2 * Math.PI * Math.sqrt(r ** 3 / GM_EARTH)) < 1);
});

test('orbit elements of a known ellipse', () => {
  const rp = R_EARTH + 300e3, ra = R_EARTH + 900e3, a = (rp + ra) / 2;
  const v = Math.sqrt(GM_EARTH * (2 / rp - 1 / a));
  const el = elements([rp, 0, 0], [0, 0, -v]);
  assert.ok(Math.abs(el.periAlt - 300e3) < 1 && Math.abs(el.apoAlt - 900e3) < 1, JSON.stringify([el.periAlt, el.apoAlt]));
  assert.ok(add([1, 2, 3], [1, 1, 1])[2] === 4);
});
