import test from 'node:test';
import assert from 'node:assert/strict';
import { ARCHIVE_RECORDS } from '../../exuno/world/records.js';
import { WORLD_TIMELINE, WORLD_END_DATE } from '../../exuno/world/timeline.js';
import { ORG_LIST } from '../../exuno/world/organisations.js';
import { GLOSSARY } from '../../exuno/world/glossary.js';

const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;

test('8-12 records with unique refs in house format, ref year = date year', () => {
  assert.ok(ARCHIVE_RECORDS.length >= 8 && ARCHIVE_RECORDS.length <= 12);
  const refs = ARCHIVE_RECORDS.map((r) => r.ref);
  assert.equal(new Set(refs).size, refs.length, 'refs unique');
  for (const r of ARCHIVE_RECORDS) {
    assert.match(r.ref, /^EX-[A-Z]{2}-\d{4}-\d{4}$/);
    assert.equal(r.ref.slice(6, 10), r.date.slice(0, 4), `${r.ref} ref year`);
  }
});

test('filePanel shape: title, source, release, date, 1-3 pages of 60-180 words', () => {
  for (const r of ARCHIVE_RECORDS) {
    assert.ok(r.title && typeof r.title === 'string', r.ref);
    assert.ok(r.source && typeof r.source === 'string', r.ref);
    assert.ok(['open', 'staff', 'restricted'].includes(r.release), r.ref);
    assert.ok(Array.isArray(r.pages) && r.pages.length >= 1 && r.pages.length <= 3, r.ref);
    for (const [i, p] of r.pages.entries()) {
      const n = words(p);
      assert.ok(n >= 60 && n <= 180, `${r.ref} page ${i + 1} has ${n} words`);
    }
  }
});

test('record dates fall within 2089-01-01..WORLD_END_DATE and are sorted', () => {
  let prev = '';
  for (const r of ARCHIVE_RECORDS) {
    assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(!Number.isNaN(Date.parse(r.date)), r.ref);
    assert.ok(r.date >= '2089-01-01' && r.date <= WORLD_END_DATE, `${r.ref} ${r.date}`);
    assert.ok(r.date >= prev, `${r.ref} out of order`);
    prev = r.date;
  }
});

test('records are invented defaults with a basis that resolves to world data', () => {
  const ids = {
    timeline: new Set(WORLD_TIMELINE.map((e) => e.id)),
    org: new Set(ORG_LIST.map((o) => o.id)),
    glossary: new Set(GLOSSARY.map((g) => g.id)),
  };
  for (const r of ARCHIVE_RECORDS) {
    assert.equal(r.status, 'default', r.ref);
    assert.ok(Array.isArray(r.basis) && r.basis.length > 0, r.ref);
    for (const b of r.basis) {
      const [kind, id] = b.split(':');
      assert.ok(ids[kind] && ids[kind].has(id), `${r.ref} basis ${b} does not resolve`);
    }
    assert.ok(ids.org.has(r.orgId), `${r.ref} orgId`);
    assert.equal(r.source, ORG_LIST.find((o) => o.id === r.orgId).name.replace(/ \(.*\)$/, ''), `${r.ref} source matches org`);
  }
});

test('records are consistent with the timeline (no record before an event it leans on)', () => {
  for (const r of ARCHIVE_RECORDS) {
    const year = Number(r.date.slice(0, 4));
    for (const b of r.basis.filter((x) => x.startsWith('timeline:'))) {
      const e = WORLD_TIMELINE.find((x) => x.id === b.slice(9));
      // An event may be referenced as a looming deadline only if it is the 2GC.
      if (e.id === 'second-great-cataclysm') continue;
      assert.ok(year >= e.year, `${r.ref} (${r.date}) leans on ${e.id} (${e.year})`);
    }
  }
});

test('topic gates: text mentioning an event never predates it', () => {
  const gates = [
    [/\b(war|draft)\b/i, 2095, 'Apex War / Draft'],
    [/great freeze|\bthe cold\b/i, 2092, 'Great Freeze'],
    [/interloper/i, 2090, "Interloper's Intervention"],
    [/new light in the sky|\butu\b/i, 2090, 'Advent of Utu'],
  ];
  for (const r of ARCHIVE_RECORDS) {
    const text = r.title + ' ' + r.pages.join(' ');
    const year = Number(r.date.slice(0, 4));
    for (const [re, from, label] of gates) {
      if (re.test(text)) assert.ok(year >= from, `${r.ref} mentions ${label} before ${from}`);
    }
  }
});

test('no invented physics figures for the Interloper or Utu', () => {
  for (const r of ARCHIVE_RECORDS) {
    const text = r.pages.join(' ');
    if (!/interloper|\butu\b/i.test(text)) continue;
    assert.doesNotMatch(text, /\d[\d,.]*\s*(kg|tonnes?|km\/s|AU|light[- ]years?|solar mass|earth mass|days to)/i, r.ref);
  }
});
