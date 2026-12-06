// The Noah Protocol (unofficial fan game): packs scenarios/noah-protocol/index.html, its modules (the scenario, world/ and kit/), its style sheets
// and its fonts into one self-contained HTML file that opens from disk (file://) or on a phone, with no server.
//   node scenarios/noah-protocol/tools/bundle.mjs [out.html]              Lift Operations console, default .build/noah-protocol-game/index.html
//   node scenarios/noah-protocol/tools/bundle.mjs --page desk [out.html]  the dossier desk, default .build/noah-protocol-desk/index.html
// Same rules as tools/bundle.mjs: named exports (a default export must have exactly one importer), relative imports
// inside kit/, world/ and scenarios/noah-protocol/ only, one import per line, no `import { a as b }`, and no top-level name declared in
// two modules (the build stops if so). `export { a, b };` lists are allowed when every name is declared above.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ALLOWED = ['kit', 'world', 'scenarios/noah-protocol'].map(d => path.join(ROOT, d) + path.sep);
const IMPORT = /^import\s+(?:\{([^}]*)\}|(\w+))\s+from\s+'(\.[^']+)';\s*$/;
export const PAGES = {
  console: { dir: 'scenarios/noah-protocol', entry: 'ui/app.js', start: 'startNoahGame', mount: 'np', out: '.build/noah-protocol-game/index.html' },
  lifts: { dir: 'scenarios/noah-protocol/lifts', entry: 'ui/lifts-app.js', start: 'startLifts', mount: 'lifts', out: '.build/noah-protocol-lifts/index.html' },
  desk: { dir: 'scenarios/noah-protocol/desk', entry: 'ui/desk-app.js', start: 'startDesk', mount: 'desk', out: '.build/noah-protocol-desk/index.html' },
};

export function bundleGame(pageId = 'console') {
  const page = PAGES[pageId];
  if (!page) throw new Error(`unknown page ${pageId}`);
  const PAGE_DIR = path.join(ROOT, page.dir);
  const ENTRY = path.join(PAGE_DIR, page.entry);
  const order = [], seen = new Set(), defaults = new Map();
  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!line.startsWith('import ')) continue;
      const m = IMPORT.exec(line);
      if (!m) throw new Error(`${path.relative(ROOT, file)}: import the bundler cannot read: ${line}`);
      if (m[1] && /\bas\b/.test(m[1])) throw new Error(`${path.relative(ROOT, file)}: renamed import is not supported: ${line}`);
      const dep = path.resolve(path.dirname(file), m[3]);
      if (!ALLOWED.some(a => dep.startsWith(a))) throw new Error(`${path.relative(ROOT, file)} imports outside kit/, world/ and scenarios/noah-protocol/: ${m[3]}`);
      if (m[2]) {
        if (defaults.has(dep) && defaults.get(dep) !== m[2]) throw new Error(`${path.relative(ROOT, dep)} default-imported under two names`);
        defaults.set(dep, m[2]);
      }
      visit(dep);
    }
    order.push(file);
  }
  visit(ENTRY);
  const names = new Map();
  const parts = order.map(file => {
    const rel = path.relative(ROOT, file);
    let src = fs.readFileSync(file, 'utf8').split('\n').filter(l => !l.startsWith('import ')).join('\n');
    if (/^export default /m.test(src)) {
      if (!defaults.has(file)) throw new Error(`${rel}: default export with no importer`);
      src = src.replace(/^export default /m, `const ${defaults.get(file)} = `);
    }
    src = src.replace(/^export (?=(?:async )?function|const|let|class)/gm, '');
    const declared = new Set([...src.matchAll(/^(?:async )?(?:function\*?|const|let|class)\s+(\w+)/gm)].map(m => m[1]));
    src = src.replace(/^export\s*\{([^}]*)\};?\s*$/gm, (all, list) => {
      for (const n of list.split(',').map(s => s.trim()).filter(Boolean)) {
        if (/\bas\b/.test(n) || !declared.has(n)) throw new Error(`${rel}: export list the bundler cannot read: ${all}`);
      }
      return '';
    });
    if (/^export /m.test(src)) throw new Error(`${rel}: export form the bundler cannot read`);
    for (const n of declared) {
      if (names.has(n)) throw new Error(`top-level name ${n} is declared in both ${names.get(n)} and ${rel}`);
      names.set(n, rel);
    }
    return `// ---- ${rel}\n${src}`;
  });
  const html = fs.readFileSync(path.join(PAGE_DIR, 'index.html'), 'utf8');
  const css = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => {
    const file = path.resolve(PAGE_DIR, m[1]);
    const text = fs.readFileSync(file, 'utf8').replace(/url\('([^')]+\.woff2)'\)/g, (all, u) => {
      const font = path.resolve(path.dirname(file), u);
      return `url('data:font/woff2;base64,${fs.readFileSync(font).toString('base64')}')`;
    });
    return `/* ${path.relative(ROOT, file)} */\n${text}`;
  }).join('\n');
  const body = `(function () {\n'use strict';\n${parts.join('\n')}\n${page.start}(document.getElementById('${page.mount}'));\n})();`;
  return html
    .replace(/(<link rel="stylesheet"[^>]*>\n?)+/, () => `<style>\n${css}\n</style>\n`)
    .replace(/<script type="module">[\s\S]*?<\/script>/, () => `<script>\n${body.replace(/<\/script/gi, '<\\/script')}\n</script>`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const pi = args.indexOf('--page');
  const pageId = pi >= 0 ? args.splice(pi, 2)[1] : 'console';
  const out = path.resolve(args[0] || path.join(ROOT, PAGES[pageId].out));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, bundleGame(pageId));
  console.log(`wrote ${path.relative(process.cwd(), out)} (${fs.statSync(out).size} bytes)`);
}
