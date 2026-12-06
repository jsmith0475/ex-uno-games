// The Noah Protocol (unofficial fan game): the preview page builds, the vendored kit is unchanged, and the Ex Uno layer
// keeps its own rules (no image files, no remote assets, fiction labelled on screen).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { bundle } from '../../tools/bundle.mjs';
import archive from '../../kit/exuno/theme/archive.js';
import { EXU_WORDS, exuMapData } from '../../kit/exuno/js/screens.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);

test('the vendored kit matches the Starwright commit it was taken from', () => {
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'kit/VENDORED.json'), 'utf8'));
  const now = walk(path.join(ROOT, 'kit')).map(f => path.relative(ROOT, f)).filter(f => f !== 'kit/VENDORED.json' && !f.startsWith('kit/exuno/')).sort();
  assert.deepEqual(now, Object.keys(v.files).sort(), 'files added to or removed from kit/');
  for (const f of now) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, f))).digest('hex'), v.files[f], `${f} was edited`);
});

test('the single-file preview builds, is self-contained and carries the fonts', () => {
  const html = bundle();
  assert.ok(!/<link rel="stylesheet"/.test(html) && !/type="module"/.test(html));
  assert.ok(!/(src|href)=["']https?:/i.test(html) && !/url\(['"]?https?:/i.test(html), 'no remote assets');
  assert.equal((html.match(/data:font\/woff2;base64,/g) || []).length, 4);
});

test('no image files and no ex-uno.com asset links anywhere in the Ex Uno layer', () => {
  for (const f of [...walk(path.join(ROOT, 'kit/exuno')), ...walk(path.join(ROOT, 'world'))]) {
    assert.ok(!/\.(png|jpe?g|gif|webp|svg|avif)$/i.test(f), f);
    if (/\.(js|css|html)$/.test(f)) assert.ok(!/ex-uno\.com[^'"\s]*\.(png|jpe?g|gif|webp|svg)/i.test(fs.readFileSync(f, 'utf8')), f);
  }
});

test('the page says on screen that this is a fan-made demo, not an official release', () => {
  assert.match(EXU_WORDS.classbar, /FAN-MADE DEMO/);
  assert.match(EXU_WORDS.classbar, /NOT AN OFFICIAL/);
  assert.match(archive.wording['gallery.fiction'], /invent|demo/i);
});

test('the map gets every lift site and orbit in the kit shape', () => {
  const d = exuMapData();
  assert.ok(d.sites.length >= 8 && d.sites.every(s => s.id && s.name && Math.abs(s.lat) <= 90 && Math.abs(s.lon) <= 180));
  assert.ok(d.orbits.every(o => o.incDeg >= 0 && o.altKm > 100));
});
