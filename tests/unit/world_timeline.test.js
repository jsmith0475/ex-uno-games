import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_TIMELINE, WORLD_END_DATE, timelineBetween } from '../../exuno/world/timeline.js';

// Canon (or earlier-study) years the timeline must agree with. Source: ex-uno.com glossary pages, re-checked;
// see docs/WORLD.md for which are canon and which are unconfirmed.
const WORLD_TEST_CANON_YEARS = {
  'outer-space-treaty-abolished': 2023,
  'space-forces-founded': 2026,
  'age-of-cataclysms': 2089,
  'phobos-incident': 2089,
  'interloper-intervention': 2090,
  'advent-of-utu': 2090,
  'great-freeze': 2092,
  'apex-war': 2095,
  'second-great-cataclysm': 2097,
};

test('WORLD_END_DATE is the 2GC', () => {
  assert.equal(WORLD_END_DATE, '2097-08-10');
  const gc = WORLD_TIMELINE.find((e) => e.id === 'second-great-cataclysm');
  assert.equal(gc.date, WORLD_END_DATE);
  assert.equal(gc.status, 'canon');
});

test('every canon-list event is present with its canon year', () => {
  for (const [id, year] of Object.entries(WORLD_TEST_CANON_YEARS)) {
    const e = WORLD_TIMELINE.find((x) => x.id === id);
    assert.ok(e, `missing timeline event ${id}`);
    assert.equal(e.year, year, `${id} year`);
  }
});

test('every canon or unconfirmed timeline event is on the canon list; defaults sit inside the cataclysm years', () => {
  for (const e of WORLD_TIMELINE) {
    if (e.status === 'default') {
      assert.ok(e.year >= 2089 && e.year <= 2097, `${e.id} default year out of range`);
      assert.ok(e.note, `${e.id} default needs a note`);
    } else {
      assert.ok(e.id in WORLD_TEST_CANON_YEARS, `${e.id} is ${e.status} but not on the canon list`);
    }
  }
});

test('Apex War spans 2095-2097 inside the Age of Cataclysms (2089-2097)', () => {
  const apex = WORLD_TIMELINE.find((e) => e.id === 'apex-war');
  assert.equal(apex.endYear, 2097);
  const aoc = WORLD_TIMELINE.find((e) => e.id === 'age-of-cataclysms');
  assert.deepEqual([aoc.year, aoc.endYear], [2089, 2097]);
});

test('canon order of the Age of Cataclysms is respected (Interloper, then Utu, then Great Freeze)', () => {
  const idx = (id) => WORLD_TIMELINE.findIndex((e) => e.id === id);
  assert.ok(idx('interloper-intervention') < idx('advent-of-utu'));
  assert.ok(idx('advent-of-utu') < idx('great-freeze'));
  assert.ok(idx('great-freeze') < idx('second-great-cataclysm'));
});

test('events are sorted by year (then exact date)', () => {
  for (let i = 1; i < WORLD_TIMELINE.length; i++) {
    const a = WORLD_TIMELINE[i - 1], b = WORLD_TIMELINE[i];
    assert.ok(a.year <= b.year, `${a.id} before ${b.id}`);
    if (a.year === b.year && a.date && b.date) assert.ok(a.date <= b.date);
  }
});

test('nothing is dated after WORLD_END_DATE', () => {
  const endYear = Number(WORLD_END_DATE.slice(0, 4));
  for (const e of WORLD_TIMELINE) {
    assert.ok(e.year <= endYear, e.id);
    if (e.endYear != null) assert.ok(e.endYear <= endYear, e.id);
    if (e.date) {
      assert.match(e.date, /^\d{4}-\d{2}-\d{2}$/);
      assert.equal(Number(e.date.slice(0, 4)), e.year);
      assert.ok(e.date <= WORLD_END_DATE, e.id);
    } else {
      assert.equal(e.date, null);
    }
  }
});

test('ids unique; every entry has a name and an own-words summary', () => {
  assert.equal(new Set(WORLD_TIMELINE.map((e) => e.id)).size, WORLD_TIMELINE.length);
  for (const e of WORLD_TIMELINE) {
    assert.ok(e.name && e.summary, e.id);
    assert.ok(e.summary.split(/\s+/).length <= 25, `${e.id} summary should be one short line`);
  }
});

test('timelineBetween is inclusive and order-preserving', () => {
  const got = timelineBetween(2090, 2092).map((e) => e.id);
  assert.deepEqual(got, ['interloper-intervention', 'advent-of-utu', 'great-freeze']);
  assert.deepEqual(timelineBetween(2092, 2090).map((e) => e.id), got);
  assert.equal(timelineBetween(2098, 2200).length, 0);
  assert.equal(timelineBetween(0, 3000).length, WORLD_TIMELINE.length);
});
