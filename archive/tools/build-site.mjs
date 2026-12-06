// Builds the web site served by GitHub Pages:
//   index.html         Lift Operations: the campaign page the game opens on (one self-contained file)
//   flight/            the flight page: the engine (engine/index.html, css/, js/, media/flora/) with the Ex Uno fonts
//   desk/index.html    the review desk (one self-contained file)
//   robots.txt, .nojekyll
// Only game files go in (no tests, docs or tools). Every page is unlisted: a noindex robots tag, and a robots.txt
// that turns crawlers away. The build stops if one of the two bundled pages holds an image, an <img>, or a link to
// a file on another site, so no Ex Uno image file or logo can slip in. The flight page's only pictures are the
// engine's own tree textures (engine/media/flora, sources in its README); it opens only through ?np=..., and sends
// anyone who arrives without that back to Lift Operations.
//   node tools/build-site.mjs [outDir]   default .build/site
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleGame } from '../scenarios/noah-protocol/tools/bundle.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOINDEX = '<meta name="robots" content="noindex, nofollow, noarchive">';

/** One bundled page ('lifts' or 'desk') as the site serves it. */
export function sitePage(pageId = 'lifts') {
  let html = bundleGame(pageId);
  if (!html.includes('<meta charset="utf-8">')) throw new Error(pageId + ' page has no charset meta to place the robots tag after');
  html = html.replace('<meta charset="utf-8">', () => `<meta charset="utf-8">\n${NOINDEX}`);
  const problems = [];
  if (/data:image\//i.test(html)) problems.push('an embedded image (data:image)');
  if (/<img\b/i.test(html)) problems.push('an <img> tag');
  if (/\b(?:src|href)\s*=\s*["']?(?:https?:)?\/\//i.test(html)) problems.push('a src or href to another site');
  if (/url\(\s*["']?(?:https?:)?\/\//i.test(html)) problems.push('a CSS url() to another site');
  if (/\bfetch\s*\(/.test(html)) problems.push('a fetch() call');
  if (problems.length) throw new Error(`${pageId} page holds ${problems.join(', ')}; check it carries no Ex Uno image or logo`);
  return html;
}

/** The flight page's index.html: the engine's page under this game's name, unlisted, reachable only as a lift. */
export function flightPage() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  ${NOINDEX}
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
  <meta name="color-scheme" content="dark">
  <meta name="theme-color" content="#040607">
  <title>The Noah Protocol: lift flight (unofficial fan-made game)</title>
  <link rel="icon" href="data:,">
  <script>if (!/[?&]np=(dock|rendezvous|lift)\\b/.test(location.search)) location.replace('../');</script>
  <link rel="stylesheet" href="css/style.css">
  <link rel="stylesheet" href="css/exuno.css" data-np="1">
</head>
<body style="background:#040607">
  <canvas id="gl" tabindex="-1"></canvas>
  <div id="ui"></div>
  <noscript><p style="padding:24px;font-family:system-ui;color:#e4f1f0">The flight page needs JavaScript.</p></noscript>
  <script type="module" src="js/main.js"></script>
</body>
</html>
`;
}

function copyDir(from, to, keep = () => true) {
  let n = 0;
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) n += copyDir(a, b, keep);
    else if (e.isFile() && keep(a)) { fs.mkdirSync(to, { recursive: true }); fs.copyFileSync(a, b); n++; }
  }
  return n;
}

export function buildSite(out) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'desk'), { recursive: true });
  fs.mkdirSync(path.join(out, 'flight'), { recursive: true });
  fs.writeFileSync(path.join(out, 'index.html'), sitePage('lifts'));
  fs.writeFileSync(path.join(out, 'desk', 'index.html'), sitePage('desk'));
  fs.writeFileSync(path.join(out, 'flight', 'index.html'), flightPage());
  const eng = path.join(ROOT, 'engine');
  let files = 0;
  files += copyDir(path.join(eng, 'js'), path.join(out, 'flight', 'js'), f => f.endsWith('.js'));
  files += copyDir(path.join(eng, 'css'), path.join(out, 'flight', 'css'), f => f.endsWith('.css'));
  files += copyDir(path.join(eng, 'media', 'flora'), path.join(out, 'flight', 'media', 'flora'), f => /\.(jpg|webp|png)$/.test(f));
  files += copyDir(path.join(ROOT, 'kit', 'exuno', 'fonts'), path.join(out, 'flight', 'fonts'), f => /\.(woff2|txt)$/.test(f));
  fs.writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  fs.writeFileSync(path.join(out, '.nojekyll'), '');
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.resolve(ROOT, process.argv[2] || '.build/site');
  const files = buildSite(out);
  console.log(`wrote ${path.relative(ROOT, out)}/ (index.html, desk/, flight/ with ${files} engine files, robots.txt)`);
}
