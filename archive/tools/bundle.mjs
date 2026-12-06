// The Noah Protocol (unofficial fan game): packs kit/exuno/index.html, its modules (kit/, kit/exuno/ and world/), its style
// sheets and its fonts into one self-contained HTML file that opens from disk or on a phone, with no server.
//   node tools/bundle.mjs [out.html]      default .build/exuno-preview/index.html
// Same rules as the kit's own bundler: named exports (a default export must have exactly one importer), relative
// imports inside kit/ and world/ only, and no top-level name declared in two modules (the build stops if so).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED = ['kit', 'world'].map(d => path.join(ROOT, d) + path.sep);
const IMPORT = /^import\s+(?:\{([^}]*)\}|(\w+))\s+from\s+'(\.[^']+)';\s*$/;

export function bundle() {
  const order = [], seen = new Set(), defaults = new Map();
  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!line.startsWith('import ')) continue;
      const m = IMPORT.exec(line);
      if (!m) throw new Error(`${path.relative(ROOT, file)}: import the bundler cannot read: ${line}`);
      const dep = path.resolve(path.dirname(file), m[3]);
      if (!ALLOWED.some(a => dep.startsWith(a))) throw new Error(`${path.relative(ROOT, file)} imports outside kit/ and world/: ${m[3]}`);
      if (m[2]) {
        if (defaults.has(dep) && defaults.get(dep) !== m[2]) throw new Error(`${path.relative(ROOT, dep)} default-imported under two names`);
        defaults.set(dep, m[2]);
      }
      visit(dep);
    }
    order.push(file);
  }
  visit(path.join(ROOT, 'kit/exuno/js/gallery.js'));
  const names = new Map();
  const parts = order.map(file => {
    const rel = path.relative(ROOT, file);
    let src = fs.readFileSync(file, 'utf8').split('\n').filter(l => !l.startsWith('import ')).join('\n');
    if (/^export default /m.test(src)) src = src.replace(/^export default /m, `const ${defaults.get(file)} = `);
    src = src.replace(/^export (?=(?:async )?function|const|let|class)/gm, '');
    if (/^export /m.test(src)) throw new Error(`${rel}: export form the bundler cannot read`);
    for (const m of src.matchAll(/^(?:async )?(?:function\*?|const|let|class)\s+(\w+)/gm)) {
      if (names.has(m[1])) throw new Error(`top-level name ${m[1]} is declared in both ${names.get(m[1])} and ${rel}`);
      names.set(m[1], rel);
    }
    return `// ---- ${rel}\n${src}`;
  });
  const pageDir = path.join(ROOT, 'kit/exuno');
  const html = fs.readFileSync(path.join(pageDir, 'index.html'), 'utf8');
  const css = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => {
    const file = path.resolve(pageDir, m[1]);
    const text = fs.readFileSync(file, 'utf8').replace(/url\('([^')]+\.woff2)'\)/g, (all, u) => {
      const font = path.resolve(path.dirname(file), u);
      return `url('data:font/woff2;base64,${fs.readFileSync(font).toString('base64')}')`;
    });
    return `/* ${path.relative(ROOT, file)} */\n${text}`;
  }).join('\n');
  const body = `(function () {\n'use strict';\n${parts.join('\n')}\nstartExuGallery(document.getElementById('kit'));\n})();`;
  return html
    .replace(/(<link rel="stylesheet"[^>]*>\n?)+/, () => `<style>\n${css}\n</style>\n`)
    .replace(/<script type="module">[\s\S]*?<\/script>/, () => `<script>\n${body.replace(/<\/script/gi, '<\\/script')}\n</script>`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.resolve(process.argv[2] || path.join(ROOT, '.build/exuno-preview/index.html'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, bundle());
  console.log(`wrote ${path.relative(process.cwd(), out)} (${fs.statSync(out).size} bytes)`);
}
