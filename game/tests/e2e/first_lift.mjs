#!/usr/bin/env node
// Plays the first mission in a real browser: title, briefing, flying by hand for a moment, then the whole mission flown
// by the crew, the map, and the after-action screen. Builds the site first and serves that, so it tests what goes on the
// web link. Needs Playwright: set PW to a node_modules folder that has it if it is not installed here.
// Pictures land in game/tests/out/.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..', '..', '..');
const SITE = join(ROOT, '.build', 'site-test'), OUT = join(HERE, '..', 'out');
execFileSync('node', [join(ROOT, 'tools', 'build-site.mjs'), '.build/site-test'], { cwd: ROOT, stdio: 'inherit' });
mkdirSync(OUT, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain' };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const body = await readFile(join(SITE, path === '/' ? 'index.html' : path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || (path === '/' ? 'text/html' : 'application/octet-stream') }); res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const require = createRequire(join(process.env.PW || join(ROOT, 'node_modules'), 'x.js'));
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [], asked = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
page.on('request', r => { if (!r.url().startsWith(base) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) asked.push(r.url()); });

let pass = 0, fail = 0;
const check = (ok, what) => { ok ? pass++ : fail++; console.log((ok ? '  ok   ' : '  FAIL ') + what); };
const shot = name => page.screenshot({ path: join(OUT, name + '.png') });
const np = js => page.evaluate(js);

// --- title, briefing, how to fly
await page.goto(base + '?q=low');
await page.waitForSelector('#s-begin', { timeout: 60000 });
check(/NOAH PROTOCOL/i.test(await page.textContent('#screen')), 'title screen names the game');
check(/unofficial/i.test(await page.textContent('body')), 'the page says it is unofficial');
await page.waitForTimeout(1500); await shot('1-title');
await page.click('#s-keys'); check(/HOW TO FLY|RESUME|BACK/i.test(await page.textContent('#screen')), 'how-to-fly screen opens');
await page.click('#s-ok');
await page.click('#s-begin'); await page.waitForSelector('#s-go');
check(/Terminal Seven/.test(await page.textContent('#screen')), 'briefing names the terminal');
await shot('2-briefing');
await page.click('#s-go');
await page.waitForFunction('window.__np && __np.state === "flight"');
check(await np('__np.mission.player.kind') === 'carrier', 'the mission starts on the bridge of the carrier');

// --- by hand: throttle up moves the ship, the helm key hands it to the crew
const v0 = await np('__np.mission.carrier.throttle');
await page.keyboard.down('w'); await np('__np.skip(3)'); await page.waitForTimeout(600); await page.keyboard.up('w');
const v1 = await np('__np.mission.carrier.throttle');
check(v1 > v0, `holding W opens the main drive (${v0} to ${v1.toFixed(2)})`);
await page.keyboard.press('m'); await page.waitForTimeout(800);
check(await np('__np.view.mode') === 'map', 'M opens the orbital map'); await shot('3-map');
await page.keyboard.press('m');
await page.keyboard.press('h'); await page.waitForTimeout(300);
check(await np('__np.mission.carrier.ctl.helm') === true, 'H gives the ship to the helm');
await np('__np.skip(175)');
check(await np('__np.mission.canLaunch()') === true, 'after the alarm an interceptor can launch');
await shot('4-alarm');
await page.keyboard.press('l'); await np('__np.skip(8)'); await page.waitForTimeout(500);
check(await np('__np.mission.player.kind') === 'interceptor', 'L puts the captain in an interceptor');
await shot('5-interceptor');
const s0 = await np('__np.mission.fighter.ctl.setSpeed');
await page.keyboard.down('w'); await page.waitForTimeout(700); await page.keyboard.up('w');
check(await np('__np.mission.fighter.ctl.setSpeed') > s0, 'W raises the interceptor\'s set speed');
check(await np('__np.mission.raiders.length') === 2 && await np('__np.mission.target() && __np.mission.target().team') === 'raider', 'two raiders, and one is targeted');

// --- the whole mission, flown by the crew
await page.goto(base + '?q=low&start=flight&auto=1');
await page.waitForFunction('window.__np && __np.state === "flight"', null, { timeout: 60000 });
await np('__np.skip(262)'); await page.waitForTimeout(1200); await shot('6-fight');
check(await np('__np.mission.phase') === 'fight', 'the fight is on at four minutes');
await np('__np.skip(600)');
const r = await np('__np.mission.result');
check(r && r.saved === 2400 && r.drivenOff === 2 && r.landed, 'flown by the crew: 2,400 aboard, both raiders driven off, interceptor landed ' + JSON.stringify(r));
await page.waitForSelector('#s-again', { timeout: 30000 });
check(/2,400/.test(await page.textContent('#screen')), 'after-action screen shows 2,400 people aboard');
await shot('7-after-action');

check(errors.length === 0, 'no errors in the browser console' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
check(asked.length === 0, 'the page asked for nothing outside its own folder' + (asked.length ? ': ' + asked.slice(0, 3).join(' ') : ''));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
