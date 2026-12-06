// The Pages site: the dossier desk, unlisted, with no images and nothing loaded from other sites.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sitePage } from '../../tools/build-site.mjs';

test('site page is the desk, carries the noindex tag and the not-canon notice', () => {
  const html = sitePage();
  assert.match(html, /<meta name="robots" content="noindex, nofollow, noarchive">/);
  assert.match(html, /startDesk\(document\.getElementById\('desk'\)\)/);
  assert.match(html, /invented for the demo and is not Ex Uno canon/);
  assert.doesNotMatch(html, /data:image\/|<img\b/i);
});
