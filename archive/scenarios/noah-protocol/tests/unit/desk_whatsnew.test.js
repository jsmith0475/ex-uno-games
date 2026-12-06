// What's New for the dossier desk (desk/core/whatsnew.js): well-formed entries, newest first, and the unseen rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WN_RELEASES, wnUnseen, wnGroupByDay, wnDayLabel, wnParts } from '../../desk/core/whatsnew.js';

test('entries are well formed and newest first', () => {
  const ids = new Set();
  let prev = '9999-99-99';
  for (const e of WN_RELEASES) {
    assert.match(e.id, /^[a-z0-9-]+$/, e.id);
    assert.ok(!ids.has(e.id), `id ${e.id} used twice`); ids.add(e.id);
    assert.match(e.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(e.date <= prev, `${e.id} is dated after the entry above it`); prev = e.date;
    assert.ok(e.title && !/\.$/.test(e.title), `${e.id}: title without a full stop`);
    assert.ok(e.text.length > 20 && e.text.length < 400, `${e.id}: one or two sentences`);
    assert.doesNotMatch(e.title + e.text, /[–—]|<|\*|`/, `${e.id}: no long dashes or markup`);
    for (const part of wnParts(e.text)) if (typeof part !== 'string') assert.match(part.href, /^https:\/\//);
  }
});

test('unseen: all for a first visit or an unknown id, none after the newest, the newer ones otherwise', () => {
  assert.equal(wnUnseen(null).length, WN_RELEASES.length);
  assert.equal(wnUnseen('no-such-id').length, WN_RELEASES.length);
  assert.equal(wnUnseen(WN_RELEASES[0].id).length, 0);
  assert.deepEqual(wnUnseen(WN_RELEASES[2].id).map(e => e.id), [WN_RELEASES[0].id, WN_RELEASES[1].id]);
});

test('grouping by day and day labels', () => {
  const g = wnGroupByDay();
  assert.equal(g.reduce((n, d) => n + d.entries.length, 0), WN_RELEASES.length);
  assert.equal(wnDayLabel('2026-12-05'), '5 December 2026');
  assert.deepEqual(wnParts('see [the site](https://example.org) now'), ['see ', { label: 'the site', href: 'https://example.org' }, ' now']);
});
