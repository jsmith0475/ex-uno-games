import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { WORLD_TIMELINE } from '../../exuno/world/timeline.js';
import { ORG_LIST } from '../../exuno/world/organisations.js';
import { GLOSSARY } from '../../exuno/world/glossary.js';
import { LIFT_SITES, FLEET_ORBITS, PLACES_FICTION_NOTE } from '../../exuno/world/places.js';
import { ARCHIVE_RECORDS } from '../../exuno/world/records.js';

const WORLD_DIR = fileURLToPath(new URL('../../exuno/world/', import.meta.url));
const STATUSES = new Set(['canon', 'default', 'unconfirmed']);
const SITE = /^https:\/\/www\.ex-uno\.com\//;

const all = [
  ...WORLD_TIMELINE.map((e) => ['timeline', e.id, e]),
  ...ORG_LIST.map((e) => ['org', e.id, e]),
  ...GLOSSARY.map((e) => ['glossary', e.id, e]),
  ...LIFT_SITES.map((e) => ['site', e.id, e]),
  ...FLEET_ORBITS.map((e) => ['orbit', e.id, e]),
  ...ARCHIVE_RECORDS.map((e) => ['record', e.ref, e]),
];

test('every entry has a valid status; canon has an ex-uno.com source; non-canon explains itself', () => {
  for (const [kind, id, e] of all) {
    assert.ok(STATUSES.has(e.status), `${kind} ${id} status ${e.status}`);
    if (e.status === 'canon') assert.match(String(e.source), SITE, `${kind} ${id} canon needs a source page`);
    if (e.status === 'unconfirmed') assert.ok(e.note, `${kind} ${id} unconfirmed needs a note`);
  }
});

test('organisations: unique ids, own-words role, insignia are slots only', () => {
  assert.equal(new Set(ORG_LIST.map((o) => o.id)).size, ORG_LIST.length);
  for (const o of ORG_LIST) {
    assert.ok(o.name && o.short && o.role, o.id);
    assert.ok(o.insignia && typeof o.insignia === 'object', o.id);
    assert.deepEqual(Object.keys(o.insignia).sort(), ['asset', 'note'], o.id);
    assert.equal(o.insignia.asset, 'official-wanted', o.id);
    for (const v of Object.values(o.insignia)) {
      assert.doesNotMatch(String(v), /data:|https?:|\.(png|svg|jpe?g|gif|webp)\b|<svg/i, `${o.id} insignia must be a slot`);
    }
  }
  for (const id of ['unjsc', 'orc', 'royal-space-navy', 'fal-group']) {
    assert.equal(ORG_LIST.find((o) => o.id === id)?.status, 'canon', id);
  }
});

test('glossary covers the required terms with short definitions', () => {
  const need = ['noah-protocol', 'interloper', 'utu', 'age-of-cataclysms', 'second-great-cataclysm', 'human-remnant',
    'space-navies', 'fal-group', 'colonisation', 'wars-first-space-age', 'the-draft'];
  for (const id of need) assert.ok(GLOSSARY.find((g) => g.id === id), id);
  assert.equal(new Set(GLOSSARY.map((g) => g.id)).size, GLOSSARY.length);
  for (const g of GLOSSARY) {
    assert.ok(g.term && g.definition, g.id);
    assert.ok(g.definition.split(/\s+/).length <= 30, `${g.id} definition too long`);
  }
});

test('lift sites: 8-10 defaults with kit shape and valid, low-latitude coordinates', () => {
  assert.ok(LIFT_SITES.length >= 8 && LIFT_SITES.length <= 10);
  assert.equal(new Set(LIFT_SITES.map((s) => s.id)).size, LIFT_SITES.length);
  for (const s of LIFT_SITES) {
    assert.ok(s.id && s.name, s.id);
    assert.equal(s.status, 'default', s.id);
    assert.match(s.note, /names no launch sites/, s.id);
    assert.ok(Number.isFinite(s.lat) && s.lat >= -90 && s.lat <= 90, `${s.id} lat`);
    assert.ok(Number.isFinite(s.lon) && s.lon >= -180 && s.lon <= 180, `${s.id} lon`);
    assert.ok(Math.abs(s.lat) <= 35, `${s.id} should be near the equator`);
  }
  assert.match(PLACES_FICTION_NOTE, /not Ex Uno canon/);
});

test('fleet orbits: 2-3 defaults with kit shape and sane values', () => {
  assert.ok(FLEET_ORBITS.length >= 2 && FLEET_ORBITS.length <= 3);
  for (const o of FLEET_ORBITS) {
    assert.equal(o.status, 'default', o.id);
    assert.ok(o.incDeg >= 0 && o.incDeg <= 180, o.id);
    assert.ok(o.raanDeg >= 0 && o.raanDeg < 360, o.id);
    assert.ok(o.altKm >= 160 && o.altKm <= 40000, o.id);
  }
});

test('world modules: named exports only, no imports, no top-level name collisions', () => {
  const files = readdirSync(WORLD_DIR).filter((f) => f.endsWith('.js'));
  assert.ok(files.length >= 5);
  const seen = new Map();
  for (const f of files) {
    const src = readFileSync(join(WORLD_DIR, f), 'utf8');
    assert.doesNotMatch(src, /export\s+default/, `${f} default export`);
    assert.doesNotMatch(src, /^\s*import\b|\bimport\s*\(|\brequire\s*\(/m, `${f} must not import`);
    const re = /^(?:export\s+)?(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)/gm;
    for (const m of src.matchAll(re)) {
      assert.ok(!seen.has(m[1]), `${m[1]} declared in both ${seen.get(m[1])} and ${f}`);
      seen.set(m[1], f);
    }
  }
});
