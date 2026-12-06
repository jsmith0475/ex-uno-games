// The Noah Protocol: the "Ex Uno archive" theme is complete, readable and on-style, and its extra style sheet only
// paints (no literal colours, no words, no layout changes to kit screens, scoped to the theme).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateTheme, contrastPairs, contrastRatio, labDistance, themeVars, WORDING_KEYS } from '../../kit/js/theme.js';
import theme from '../../kit/exuno/theme/archive.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '');
const ARCHIVE_CSS = stripComments(read('kit/exuno/css/archive.css'));
const SCOPE = '[data-kit-theme="exuno-archive"]';

// Split a style sheet into { prelude, body } blocks at the top level of `src`.
function blocks(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const open = src.indexOf('{', i);
    if (open < 0) { assert.equal(src.slice(i).trim(), '', 'stray text after the last rule'); break; }
    let depth = 1, j = open + 1;
    while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
    assert.equal(depth, 0, 'unbalanced braces');
    out.push({ prelude: src.slice(i, open).trim(), body: src.slice(open + 1, j - 1) });
    i = j;
  }
  return out;
}
// Every style rule (selector + declarations), looking inside @media; @keyframes and @font-face are returned apart.
function styleRules(src, acc = { rules: [], keyframes: [], fontFaces: [] }) {
  for (const b of blocks(src)) {
    if (/^@media\b/.test(b.prelude)) styleRules(b.body, acc);
    else if (/^@(-webkit-)?keyframes\b/.test(b.prelude)) acc.keyframes.push(b);
    else if (/^@font-face\b/.test(b.prelude)) acc.fontFaces.push(b);
    else if (b.prelude.startsWith('@')) assert.fail('unexpected at-rule ' + b.prelude);
    else acc.rules.push({ selectors: b.prelude.split(',').map(s => s.trim()), body: b.body });
  }
  return acc;
}
const parsed = styleRules(ARCHIVE_CSS);

test('the theme is complete and valid', () => {
  assert.deepEqual(validateTheme(theme), []);
  assert.equal(theme.id, 'exuno-archive');
  assert.equal(theme.name, 'Ex Uno archive');
  for (const k of WORDING_KEYS) assert.ok(theme.wording[k] && theme.wording[k].trim(), k);
});

test('every contrast pair meets WCAG AA', () => {
  for (const p of contrastPairs(theme)) {
    const r = contrastRatio(p.fg, p.bg);
    assert.ok(r >= p.min, `${p.name} is ${r.toFixed(2)}, needs ${p.min}`);
  }
});

test('the accent stays on-style: within Lab distance 12 of the documented cyan', () => {
  const d = labDistance(theme.color.accent, '#73dddd');
  assert.ok(d <= 12, `accent ${theme.color.accent} is ${d.toFixed(1)} from #73dddd`);
});

test('the style choices the brief asks for', () => {
  assert.equal(theme.font.labelCase, 'upper');
  assert.ok(theme.font.labelTracking >= 0.1, 'wide tracking');
  assert.equal(theme.shape.corner, 'bracket');
  assert.equal(theme.shape.panelBorder, 'left');
  assert.ok(['dots', 'lines'].includes(theme.globe.style));
  assert.match(theme.font.display, /^Oxanium\b/);
  assert.match(theme.font.body, /^"Fira Sans"/);
  assert.equal(theme.wording['console.title'], 'NOAH PROTOCOL // LIFT OPERATIONS');
  assert.equal(theme.wording['file.ref'], 'File');
  assert.match(theme.wording['file.pages'], /\{n\}/);
  assert.match(theme.wording['file.pages'], /\{total\}/);
  assert.match(theme.wording['gallery.fiction'], /invented/i);
  assert.match(theme.wording['gallery.fiction'], /demo/i);
});

test('the theme file imports nothing', () => {
  const src = stripComments(read('kit/exuno/theme/archive.js')).replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/^\s*import\b|\bimport\s*\(|\brequire\s*\(/m.test(src), 'theme file imports something');
});

test('archive.css holds no literal colours', () => {
  const hit = /(['"\s:(,])#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|\b(?:white|black|red|cyan|teal|orange|blue|green|yellow|gray|grey|aqua|lime|navy|maroon|purple|fuchsia|silver|olive)\b/i.exec(ARCHIVE_CSS);
  assert.equal(hit, null, `literal colour: ${hit && hit[0]}`);
});

test('archive.css puts no words in content', () => {
  for (const m of ARCHIVE_CSS.matchAll(/\bcontent\s*:\s*([^;}]*)/g))
    assert.match(m[1].trim(), /^(?:''|""|none)$/, 'content must be empty: ' + m[0]);
});

test('every --k-* property archive.css uses is one themeVars() sets', () => {
  const set = new Set(Object.keys(themeVars(theme)));
  const used = [...ARCHIVE_CSS.matchAll(/var\((--k-[a-z0-9-]+)/g)].map(m => m[1]);
  assert.ok(used.length > 0);
  for (const v of used) assert.ok(set.has(v), `${v} is not set by themeVars()`);
  assert.ok(!/--k-[a-z0-9-]+\s*:/.test(ARCHIVE_CSS), 'archive.css must not set --k-* properties itself');
});

test('every archive.css rule is scoped to the theme root', () => {
  assert.ok(parsed.rules.length > 0);
  for (const r of parsed.rules) for (const s of r.selectors)
    assert.ok(s.startsWith(SCOPE), 'unscoped selector: ' + s);
  for (const k of parsed.keyframes) assert.match(k.prelude, /^@keyframes\s+x-/, 'keyframes must use the x- prefix');
  assert.match(read('kit/exuno/css/archive.css'), /prefers-reduced-motion:\s*reduce/);
});

test('archive.css never changes the layout of kit elements', () => {
  const LAYOUT = /(?:^|[;{\s])((?:min-|max-)?(?:width|height)|inline-size|block-size|grid(?:-[a-z-]+)?|position|top|left|right|bottom|inset(?:-[a-z-]+)?|margin(?:-[a-z-]+)?|padding(?:-[a-z-]+)?|display|flex(?:-[a-z-]+)?|float|gap|order|aspect-ratio|font-size|line-height|border(?:-(?:top|left|right|bottom))?-width|zoom|transform|translate|scale)\s*:/;
  for (const r of parsed.rules) {
    if (!r.selectors.some(s => /\.k-/.test(s))) continue;
    const hit = LAYOUT.exec(r.body);
    assert.equal(hit, null, `${r.selectors.join(', ')} sets ${hit && hit[1]}`);
  }
});

test('fonts.css references only files that exist, each beside its OFL licence', () => {
  const css = stripComments(read('kit/exuno/css/fonts.css'));
  const urls = [...css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map(m => m[1]);
  assert.ok(urls.length > 0 || /local\(/.test(css), 'fonts.css has no sources');
  for (const u of urls) {
    assert.ok(!/^[a-z]+:/i.test(u) && u.startsWith('../fonts/'), 'font url must be relative under ../fonts/: ' + u);
    const file = path.resolve(ROOT, 'kit/exuno/css', u);
    assert.ok(fs.existsSync(file), 'missing font file ' + u);
    assert.equal(fs.readFileSync(file).subarray(0, 4).toString('latin1'), 'wOF2', u + ' is not woff2');
    assert.ok(fs.existsSync(path.join(path.dirname(file), 'OFL.txt')), 'no OFL.txt beside ' + u);
    assert.match(fs.readFileSync(path.join(path.dirname(file), 'OFL.txt'), 'utf8'), /SIL Open Font License/);
  }
});

test('no image files anywhere under kit/exuno/', () => {
  const found = [];
  const walk = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(png|jpe?g|gif|webp|svg)$/i.test(e.name)) found.push(path.relative(ROOT, p));
    }
  };
  walk(path.join(ROOT, 'kit/exuno'));
  walk(path.join(ROOT, 'world'));
  assert.deepEqual(found, []);
});
