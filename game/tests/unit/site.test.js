// The repository and the web page are public. These checks keep private things and old names out of the new game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROOT = join(GAME, '..');
function files(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) { if (n !== 'out' && n !== 'node_modules') files(p, out); } else out.push(p);
  }
  return out;
}
const own = [...files(GAME).filter(p => !p.includes('/lib/') && !p.includes('/js/data/') && /\.(js|mjs|html|css|md)$/.test(p)),
  join(ROOT, 'README.md'), join(ROOT, 'tools', 'build-site.mjs'), join(ROOT, 'package.json')];
const me = fileURLToPath(import.meta.url);

test('no private paths, addresses or session links in the new game', () => {
  const bad = [new RegExp('/Us' + 'ers/'), new RegExp('claude\\.ai/' + 'code'), new RegExp('Drop' + 'box', 'i'), /[\w.+-]+@[\w-]+\.(com|net|org)/];
  for (const p of own) {
    if (p === me) continue;
    const s = readFileSync(p, 'utf8');
    for (const re of bad) assert.ok(!re.test(s), `${p} matches ${re}`);
  }
});

test('the game borrows nothing from the old games or from other people\'s ships', () => {
  const words = [/star ?wright/i, /\bkerbal\b/i, /enterprise/i, /galactica/i, /\bviper\b/i, /starfleet/i, /\bcylon\b/i, /archive\//];
  for (const p of files(join(GAME, 'js')).concat(join(GAME, 'index.html'))) {
    if (p.includes('/js/data/')) continue;
    const s = readFileSync(p, 'utf8');
    for (const re of words) assert.ok(!re.test(s), `${p} matches ${re}`);
  }
});

test('saved data uses the game\'s own storage names', () => {
  for (const p of files(join(GAME, 'js'))) {
    const s = readFileSync(p, 'utf8');
    for (const m of s.matchAll(/(?:getItem|setItem)\(\s*'([^']+)'/g)) assert.ok(m[1].startsWith('exuno-noah.'), `${p}: ${m[1]}`);
    for (const m of s.matchAll(/_KEY = '([^']+)'/g)) assert.ok(m[1].startsWith('exuno-noah.'), `${p}: ${m[1]}`);
  }
});

test('the page is unlisted, says it is fan-made and loads no outside files', () => {
  const html = readFileSync(join(GAME, 'index.html'), 'utf8');
  assert.match(html, /name="robots" content="noindex/);
  assert.match(html, /UNOFFICIAL FAN-MADE GAME/);
  assert.ok(!/(src|href)="https?:/.test(html), 'no outside links in the page');
  for (const p of files(join(GAME, 'js')).concat(files(join(GAME, 'css')))) {
    const s = readFileSync(p, 'utf8');
    assert.ok(!/fetch\(|XMLHttpRequest|@import url|url\(\s*['"]?https?:/.test(s), `${p} reaches outside`);
  }
});
