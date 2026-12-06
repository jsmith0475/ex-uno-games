// The Pages site: Lift Operations at the root, the flight page under flight/, the review desk under desk/. All
// unlisted; the two bundled pages hold no images and load nothing from other sites.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sitePage, flightPage, buildSite } from '../../tools/build-site.mjs';

test('site root is Lift Operations, unlisted, with the fan-game notice', () => {
  const html = sitePage();
  assert.match(html, /<meta name="robots" content="noindex, nofollow, noarchive">/);
  assert.match(html, /startLifts\(document\.getElementById\('lifts'\)\)/);
  assert.match(html, /UNOFFICIAL FAN GAME/);
  assert.match(html, /placeholders, not canon/);
  assert.doesNotMatch(html, /data:image\/|<img\b/i);
});

test('the desk page is still built, unlisted, with the not-canon notice', () => {
  const html = sitePage('desk');
  assert.match(html, /<meta name="robots" content="noindex, nofollow, noarchive">/);
  assert.match(html, /startDesk\(document\.getElementById\('desk'\)\)/);
  assert.match(html, /invented for the demo and is not Ex Uno canon/);
  assert.doesNotMatch(html, /data:image\/|<img\b/i);
});

test('the flight page is unlisted, opens only as a lift, and loads nothing from another site', () => {
  const html = flightPage();
  assert.match(html, /noindex, nofollow, noarchive/);
  assert.match(html, /location\.replace\('\.\.\/'\)/);
  assert.doesNotMatch(html, /\b(?:src|href)\s*=\s*["']?(?:https?:)?\/\//i);
  assert.doesNotMatch(html, /Starwright/);
});

test('the built site has the three pages and the flight engine, and no tests or docs', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'exuno-site-'));
  try {
    buildSite(out);
    for (const f of ['index.html', 'desk/index.html', 'flight/index.html', 'flight/js/main.js', 'flight/js/np/np.js', 'flight/css/exuno.css', 'flight/fonts/Oxanium/Oxanium-Variable-latin.woff2', 'robots.txt', '.nojekyll']) {
      assert.ok(fs.existsSync(path.join(out, f)), f);
    }
    assert.ok(!fs.existsSync(path.join(out, 'flight', 'tests')) && !fs.existsSync(path.join(out, 'flight', 'docs')));
    // the storage names must not be the ones Starwright uses on the same web origin
    const career = fs.readFileSync(path.join(out, 'flight/js/core/career.js'), 'utf8');
    assert.doesNotMatch(career, /['"`]starwright\.(save|scenario|settings|quicksave)/);
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});
