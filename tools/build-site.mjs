#!/usr/bin/env node
// Builds the folder that goes on the web link: the new game and nothing else. The old games in archive/ are not copied,
// and neither are tests, tools or notes. Usage: node tools/build-site.mjs [out-folder]
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INTROS } from '../game/js/story/intros.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, process.argv[2] || '_site');
const GAME = join(ROOT, 'game');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
// models.html is the single-ship viewer the fleet codex embeds; it carries its own noindex tag.
for (const name of ['index.html', 'models.html', 'css', 'js', 'lib']) cpSync(join(GAME, name), join(OUT, name), { recursive: true });
// media/ holds the act-intro cinematics (bundled so the game never reaches outside its own folder); optional.
if (existsSync(join(GAME, 'media'))) cpSync(join(GAME, 'media'), join(OUT, 'media'), { recursive: true });
writeFileSync(join(OUT, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
writeFileSync(join(OUT, '.nojekyll'), '');

// Checks: the page must be unlisted and must not pull anything from outside its own folder.
function walk(dir, out = []) { for (const n of readdirSync(dir)) { const p = join(dir, n); statSync(p).isDirectory() ? walk(p, out) : out.push(p); } return out; }
const all = walk(OUT);
const html = readFileSync(join(OUT, 'index.html'), 'utf8');
const problems = [];
if (!/name="robots" content="noindex/.test(html)) problems.push('index.html has no noindex tag');
if (/(src|href)="https?:/.test(html)) problems.push('index.html links to an outside address');
for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
  if (m[1].startsWith('data:')) continue;
  if (!existsSync(join(OUT, m[1]))) problems.push(`index.html points at a missing file: ${m[1]}`);
}
for (const p of all) {
  if (/\.(png|jpe?g|gif|webp|glb|gltf|mp3|ogg|wav)$/i.test(p)) problems.push(`picture, model or sound file in the site: ${p}`);
  if (/archive|tests|\.test\./.test(p.slice(OUT.length))) problems.push(`not part of the game: ${p}`);
}
// every import inside the game's own code must land on a file that was copied
for (const p of all.filter(f => f.endsWith('.js') && !f.includes('/lib/'))) {
  for (const m of readFileSync(p, 'utf8').matchAll(/from\s+'(\.[^']+)'/g)) {
    if (!existsSync(join(dirname(p), m[1]))) problems.push(`${p} imports a missing file: ${m[1]}`);
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
const bytes = all.reduce((n, p) => n + statSync(p).size, 0);
const intros = INTROS.filter(i => existsSync(join(OUT, 'media', 'intros', `${i.key}.mp4`))).length;
console.log(`site built: ${all.length} files, ${(bytes / 1e6).toFixed(1)} MB, in ${OUT}; act-intro clips: ${intros}/${INTROS.length}${intros < INTROS.length ? ' (missing clips fall back to a title card)' : ''}`);
