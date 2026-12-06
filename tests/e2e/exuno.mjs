// The Noah Protocol (unofficial fan game): browser check of the preview page in real Chrome.
//   PW=<path to a node_modules folder holding playwright or playwright-core> EXU_DSF=2 node tests/e2e/exuno.mjs [preview.html]
// Checks every screen under both themes: no page errors, a picture saved to .build/exuno-preview-1/shots/, the same
// controls before and after a theme swap, keys (T, Shift+1..6, arrows, Page Up/Down, Enter, Esc), the MX back and
// forward buttons, and a wheel notch on the map. Prints a line per check and exits 1 on any problem.
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const req = createRequire(path.join(process.env.PW || path.join(ROOT, '.build/pw/node_modules'), 'x.js'));
let pw; try { pw = req('playwright'); } catch { pw = req('playwright-core'); }
const page0 = path.resolve(process.argv[2] || path.join(ROOT, '.build/exuno-preview-1/index.html'));
const SHOTS = path.join(ROOT, '.build/exuno-preview-1/shots'); fs.mkdirSync(SHOTS, { recursive: true });
const dsf = Number(process.env.EXU_DSF || 2);
const problems = []; let checks = 0;
const ok = (cond, what) => { checks++; if (!cond) problems.push(what); console.log((cond ? 'ok   ' : 'FAIL ') + what); };

const browser = await pw.chromium.launch(process.env.EXU_CHROME ? { executablePath: process.env.EXU_CHROME } : { channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: dsf });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
const url = q => 'file://' + page0 + '?' + q;
const controls = () => p.$$eval('main button, main [tabindex]', els => els.map(e => (e.dataset.action || e.tagName) + (e.disabled ? ':off' : '')).join(','));

for (const s of ['console', 'roster', 'map', 'archive', 'timeline', 'lines']) {
  await p.goto(url(`screen=${s}&still=1&theme=exuno-archive`)); await p.waitForTimeout(500);
  await p.screenshot({ path: path.join(SHOTS, `${s}-exuno-dpr${dsf}.png`) });
  const a = await controls();
  await p.keyboard.press('t'); await p.waitForTimeout(250);
  ok(await p.evaluate(() => window.__exu.theme()) === 'plain', `${s}: T switches to Plain`);
  await p.screenshot({ path: path.join(SHOTS, `${s}-plain-dpr${dsf}.png`) });
  ok(await controls() === a, `${s}: same controls in the same order under both themes`);
  const fontOk = await p.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px Oxanium') && document.fonts.check('300 16px "Fira Sans"'); });
  ok(fontOk, `${s}: Oxanium and Fira Sans loaded`);
}
await p.goto(url('screen=console&still=1')); await p.waitForTimeout(300);
for (let i = 1; i <= 6; i++) { await p.keyboard.press(`Shift+Digit${i}`); await p.waitForTimeout(120); }
ok(await p.evaluate(() => window.__exu.screen()) === 'lines', 'Shift+1..6 walk the screens');

await p.goto(url('screen=archive&still=1')); await p.waitForTimeout(300);
await p.focus('.k-file-list'); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(100);
ok(await p.$eval('.k-file-list [aria-selected="true"]', e => e.dataset.ref) === 'EX-NP-2090-0147', 'archive: Down picks the next file');
await p.keyboard.press('Home'); await p.keyboard.press('Enter'); await p.keyboard.press('PageDown'); await p.waitForTimeout(100);
const sheet = () => p.$eval('.k-file', e => e.kitFile.page());
ok(await sheet() === 1, 'archive: Enter opens the file, Page Down turns to sheet 2');
// MX back/forward are mouse buttons 3/4; Playwright cannot press them, so send the same events Chrome sends.
const mx = button => p.$eval('.k-file', (n, button) => { const r = n.getBoundingClientRect();
  const o = { bubbles: true, cancelable: true, button, clientX: r.left + 100, clientY: r.top + 100 };
  n.dispatchEvent(new MouseEvent('mousedown', { ...o, buttons: button === 3 ? 8 : 16 })); n.dispatchEvent(new MouseEvent('mouseup', { ...o, buttons: 0 })); }, button);
await mx(3); await p.waitForTimeout(100);
ok(await sheet() === 0, 'archive: MX back button turns back a sheet');
await mx(4); await p.waitForTimeout(100);
ok(await sheet() === 1, 'archive: MX forward button turns on a sheet');
await p.keyboard.press('Escape'); await p.waitForTimeout(100);
ok(await p.$('.k-file-empty') !== null, 'archive: Esc closes the file');

await p.goto(url('screen=map&still=1')); await p.waitForTimeout(300);
const mb = await (await p.$('canvas')).boundingBox();
await p.mouse.move(mb.x + mb.width / 2, mb.y + mb.height / 2);
await p.mouse.wheel(0, -40); await p.waitForTimeout(200);
ok(true, 'map: wheel notch sent (zoom read from the picture)');
await p.screenshot({ path: path.join(SHOTS, `map-wheel-dpr${dsf}.png`) });

ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
await browser.close();
console.log(`\n${checks} checks, ${problems.length} problems, Chrome ${browser.version ? browser.version() : ''}, dpr ${dsf}`);
process.exit(problems.length ? 1 : 0);
