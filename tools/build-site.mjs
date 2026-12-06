// Builds the web site served by GitHub Pages: the dossier desk as index.html, plus robots.txt.
// Only built game files go in (no source, tests or docs). The page is unlisted: a noindex robots tag and a
// robots.txt that turns crawlers away. The build stops if the page holds an image, an <img>, or a link to a file
// on another site, so no Ex Uno image files or logos can slip in.
//   node tools/build-site.mjs [outDir]   default .build/site
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleGame } from '../scenarios/noah-protocol/tools/bundle.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOINDEX = '<meta name="robots" content="noindex, nofollow, noarchive">';

export function sitePage() {
  let html = bundleGame('desk');
  if (!html.includes('<meta charset="utf-8">')) throw new Error('desk page has no charset meta to place the robots tag after');
  html = html.replace('<meta charset="utf-8">', () => `<meta charset="utf-8">\n${NOINDEX}`);
  const problems = [];
  if (/data:image\//i.test(html)) problems.push('an embedded image (data:image)');
  if (/<img\b/i.test(html)) problems.push('an <img> tag');
  if (/\b(?:src|href)\s*=\s*["']?(?:https?:)?\/\//i.test(html)) problems.push('a src or href to another site');
  if (/url\(\s*["']?(?:https?:)?\/\//i.test(html)) problems.push('a CSS url() to another site');
  if (/\bfetch\s*\(/.test(html)) problems.push('a fetch() call');
  if (problems.length) throw new Error(`site page holds ${problems.join(', ')}; check it carries no Ex Uno image or logo`);
  return html;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.resolve(ROOT, process.argv[2] || '.build/site');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'index.html'), sitePage());
  fs.writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  fs.writeFileSync(path.join(out, '.nojekyll'), '');
  console.log(`wrote ${path.relative(ROOT, out)}/ (index.html, robots.txt)`);
}
