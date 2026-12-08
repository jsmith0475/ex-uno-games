#!/usr/bin/env node
// Plays the story in a real browser: title, the command deck, orders, flying by hand for a moment, a mission flown by
// the crew, a captain's decision, the ship's log, a saved game picked up again, and three more missions end to end. Builds the site first and serves that, so it tests what goes on the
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
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [], asked = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
page.on('request', r => { if (!r.url().startsWith(base) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) asked.push(r.url()); });

let pass = 0, fail = 0;
const check = (ok, what) => { ok ? pass++ : fail++; console.log((ok ? '  ok   ' : '  FAIL ') + what); };
const shot = name => page.screenshot({ path: join(OUT, name + '.png') });
const np = js => page.evaluate(js);

const state = want => page.waitForFunction(`window.__np && __np.state === "${want}"`, null, { timeout: 60000 });
const skipTo = async (test, max = 40) => { for (let i = 0; i < max; i++) { if (await np(test)) return true; await np('__np.skip(15)'); await page.waitForTimeout(150); } return false; };

// --- title, the story so far, the command deck, orders
// introvid=0 shows the act intro as its title-card fallback, so the flow is tested without loading video.
// whatsnew=0 skips the startup What's New card so the test goes straight to the title menu.
await page.goto(base + '?q=low&introvid=0&whatsnew=0');
await page.waitForSelector('#s-new', { timeout: 60000 });
check(/NOAH PROTOCOL/i.test(await page.textContent('#screen')), 'title screen names the game');
check(/unofficial/i.test(await page.textContent('body')), 'the page says it is unofficial');
await page.waitForTimeout(1500); await shot('1-title');
await page.click('#s-keys'); check(/HOW TO FLY|RESUME|BACK/i.test(await page.textContent('#screen')), 'how-to-fly screen opens');
await page.click('#s-ok');
await page.click('#s-new'); await page.waitForSelector('#s-go');
check(/Windward/.test(await page.textContent('#screen')), 'the story opens by giving the captain a ship');
await page.click('#s-go'); await page.waitForSelector('#s-orders');
const deck1 = await page.textContent('#screen');
check(/COMMAND DECK/.test(deck1) && /DAYS TO DEPARTURE/.test(deck1) && /Okafor/.test(deck1), 'command deck: the date, the days left, and the first officer talking');
await page.waitForTimeout(800); await shot('2-deck');
await page.click('#s-crew'); check(/Lindqvist/.test(await page.textContent('#screen')), 'crew screen lists the crew'); await page.click('#s-back');
await page.click('#s-list'); check(/THE FREEZE/i.test(await page.textContent('#screen')), 'mission list shows the acts'); await page.click('#s-back');
await page.click('#s-orders');
// the Act 1 intro cinematic plays before the first mission, then hands off to the orders screen
await page.waitForSelector('#intro-skip');
check(/not Ex Uno canon/i.test(await page.textContent('.intro-bar')) && /Interloper/.test(await page.textContent('.intro-stage')), 'the act intro plays before the first mission, labelled fan-made');
await page.click('#intro-skip'); await page.waitForSelector('#s-go');
check(/ORDERS/.test(await page.textContent('#screen')), 'orders screen opens'); await shot('3-orders');
await page.click('#s-go'); await state('flight');
check(await np('__np.mission.player.kind') === 'carrier', 'the mission starts on the bridge of the carrier');

// --- by hand: throttle up moves the ship, the map opens, the helm key hands it to the crew
const v0 = await np('__np.mission.carrier.throttle');
await page.keyboard.down('w'); await np('__np.skip(3)'); await page.waitForTimeout(600); await page.keyboard.up('w');
const v1 = await np('__np.mission.carrier.throttle');
check(v1 > v0, `holding W opens the main drive (${v0} to ${v1.toFixed(2)})`);
await page.keyboard.press('m'); await page.waitForTimeout(800);
check(await np('__np.view.mode') === 'map', 'M opens the orbital map'); await shot('4-map');
await page.keyboard.press('m');
await page.keyboard.press('h'); await page.waitForTimeout(300);
check(await np('__np.mission.carrier.ctl.helm') === true, 'H gives the ship to the helm');
check(await skipTo('__np.mission.canLaunch()'), 'the mission reaches the point where an interceptor can launch');
await page.keyboard.press('l'); await np('__np.skip(6)'); await page.waitForTimeout(500);
check(await np('__np.mission.player.kind') === 'interceptor', 'L puts the captain in an interceptor'); await shot('5-interceptor');
const s0 = await np('__np.mission.fighter.ctl.setSpeed');
await page.keyboard.down('w'); await page.waitForTimeout(700); await page.keyboard.up('w');
check(await np('__np.mission.fighter.ctl.setSpeed') > s0, 'W raises the interceptor\'s set speed');
if (!await np('__np.mission.fighter.ctl.helm')) await page.keyboard.press('h');
check(await np('__np.mission.fighter.ctl.helm') === true, 'the helm can fly the interceptor too');
check(await skipTo('__np.state === "debrief"', 60), 'with the helm flying, the first mission ends');
check(await np('__np.mission.result.success') === true, 'first mission is a success');
await page.waitForSelector('#s-cont'); await shot('6-log');
await page.click('#s-cont'); await page.waitForSelector('#s-orders');
const deck2 = await page.textContent('#screen');
check(/SHIP'S LOG/.test(deck2) && /Something in the Dark/i.test(deck2), 'back on the deck: the log is written and mission two is next');
await page.click('#s-sit'); await page.waitForSelector('#sitmap');
check(await page.evaluate(() => { const c = document.querySelector('#sitmap'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let ice = 0, sea = 0; for (let k = 0; k < d.length; k += 4 * 97) { if (d[k] > 150 && d[k + 2] > 180) ice++; else if (d[k + 3] && d[k] < 10) sea++; } return ice > 20 && sea > 20; }), 'the situation map draws the world with its ice');
check(/ICE LINE/.test(await page.textContent('.card')), 'and says where the ice line is');
await page.click('#s-back'); await page.waitForSelector('#s-orders');

// --- mission two, watched: the captain's decision stops the clock and is remembered
await page.click('#s-orders'); await page.click('#s-watch'); await state('flight');
check(await skipTo('__np.state === "choice"', 60), 'the mission stops for the captain\'s decision');
await page.waitForTimeout(600); await shot('7-decision');
const t0 = await np('__np.mission.time'); await page.waitForTimeout(700);
check(await np('__np.mission.time') === t0, 'the clock is stopped while deciding');
await page.keyboard.press('2'); await state('flight');
check(await np('__np.mission.out.data') === 'sealed', 'pressing 2 takes the second option');
check(await skipTo('__np.state === "debrief"', 60), 'mission two ends');
await page.click('#s-cont'); await page.waitForSelector('#s-orders');
check(await np('__np.camp.flags.data') === 'sealed' && await np('__np.camp.log.length') === 2, 'the decision is in the campaign record');

// --- the save: a fresh page offers to continue from mission three
await page.goto(base + '?q=low&whatsnew=0'); await page.waitForSelector('#s-cont', { timeout: 60000 });
check(/2 OF/.test(await page.textContent('#screen')), 'a new visit finds the saved story');
await page.click('#s-cont'); await page.waitForSelector('#s-orders');
check(/The Pass/i.test(await page.textContent('#screen')), 'continue goes to mission three');
check((await np('Object.keys(localStorage)')).every(k => k.startsWith('exuno-noah.')), 'saved under the game\'s own storage names');

// --- more missions from each act flown end to end by the crew
for (const [id, test, what] of [
  ['a1-rescue', 'r.success && r.saved === 135', 'the rescue brings 135 people off Kestrel Ring'],
  ['a1-debris-field', 'r.success', 'the debris field: pods towed home'],
  ['a2-ice-from-the-moon', 'r.success', 'ice from the Moon: containers caught in lunar orbit'],
  ['a2-keel', 'r.success', 'the keel: three sections towed into the Ark Yard'],
  ['a2-first-ark', 'r.success', 'the first ark flies and the Windward stays with her'],
  ['a3-first-lift', 'r.success && r.saved === 2400 && r.landed', 'the first lift: 2,400 aboard and the interceptor landed'],
  ['a3-the-long-way-up', 'r.success && r.saved === 840', 'the long way up: a drop-ship flown to the docking arm'],
  ['a3-requisition', 'r.success', 'requisition: Marguerite read, defended and boarded'],
  ['a3-the-offer&flags=raidersAboard:true', 'r.success && r.out.haleDeal === "hull"', 'the offer: Hale is promised a hull'],
  ['a3-the-last-lift&flags=haleDeal:hull,cruiserAlly:true', 'r.success && r.saved > 0 && r.landed', 'the last lift, with Halcyon and Hale\'s ships alongside'],
  ['f-the-tenth-of-august&flags=haleDeal:carry,cruiserAlly:true', 'r.success && r.saved === 3312', 'the last day: Hale\'s people and the pad crews aboard, and the fleet caught'],
]) {
  await page.goto(base + '?q=low&start=flight&auto=1&m=' + id); await state('flight');
  await np('__np.skip(45)'); await page.waitForTimeout(800); await shot('8-' + id);
  const done = await skipTo('__np.state === "debrief"', 60);
  check(done && await np(`(r => ${test})(__np.mission.result)`), what + ' ' + JSON.stringify(await np('__np.mission.result && __np.mission.result.lines')));
}
await page.waitForSelector('#s-again'); await shot('9-after-action');

// --- the end of the story: the record is read back on the command deck
await page.goto(base + '?q=low&whatsnew=0'); await page.waitForSelector('#s-new', { timeout: 60000 });
await page.evaluate(() => { const ids = __np.MISSIONS.map(m => m.id), done = {}; for (const id of ids) done[id] = { success: true, saved: 0, lost: 0, title: 'Done', text: 'Done.', lines: [] };
  localStorage.setItem('exuno-noah.campaign.v1', JSON.stringify({ v: 1, at: ids.length, ship: 'HRV Windward', saved: 19955, lost: 310, done, log: ids, flags: { haleDeal: 'hull', riggersListed: true, cruiserAlly: true, lastSite: 'camp', stowaways: true, gaveBarge: true, tender: 'saved' } })); });
await page.reload(); await page.waitForSelector('#s-cont', { timeout: 60000 }); await page.click('#s-cont'); await page.waitForSelector('.epilogue');
const endText = await page.textContent('#screen');
check(/opened the list/i.test(endText) && /Kestrel/.test(endText) && /19,955/.test(endText) && /THE END/.test(endText), 'after the last mission the deck shows the ending for this captain');
check(/RSN WINDWARD/.test(endText) && !/HRV/.test(endText), 'an old save with HRV Windward still opens, migrated to RSN');
check(await page.evaluate(() => document.querySelector('#s-list').getBoundingClientRect().bottom <= innerHeight), 'the ending fits on the screen with its buttons');
await shot('10-ending');
await page.click('#s-list'); await page.waitForSelector('.mrow');
check((await page.$$('.mrow')).length === 25 && /DEPARTURE/.test(await page.textContent('#screen')), 'all 25 missions are listed, with the day of departure');

// the title menus: reading pages, the ship's log with a kept story, and demo mode
await page.goto(base + '?q=low&introvid=0&whatsnew=0'); await page.waitForSelector('#s-demo');
await page.click('#s-science'); await page.waitForSelector('#live div');
const live1 = await page.textContent('#live'); await page.waitForTimeout(2500); const live2 = await page.textContent('#live');
check(/minutes/.test(live1) && /km away today/.test(live1), 'the science page shows live numbers from the flight code');
check(live1 !== live2, 'and they change as the ship moves');
await page.click('#s-back'); await page.click('#s-history');
check((await page.textContent('.card')).includes('Human Remnant') && (await page.textContent('.card')).includes('Jon Hill'), 'the back history page opens and says whose story it is');
await page.click('#s-back'); await page.click('#s-fleet');
await page.waitForSelector('#fleet-frame');
check(/RSN Windward/.test(await page.textContent('.card')) && /WHY IT MATTERS/i.test(await page.textContent('.card')), 'the fleet codex opens with a ship and its story role');
const src0 = await page.getAttribute('#fleet-frame', 'src');
await page.click('.fleet-chip[data-m="raider"]');
const src1 = await page.getAttribute('#fleet-frame', 'src');
check(/m=carrier/.test(src0) && /m=raider/.test(src1), 'picking a ship turns that ship in the live viewer');
await page.click('#s-back'); await page.click('#s-intros');
check((await page.locator('.intro-row').count()) === 4 && /Interloper/.test(await page.textContent('.card')), 'the cinematics menu lists all four act intros');
await page.click('.intro-watch[data-id="a3-first-lift"]'); await page.waitForSelector('#intro-skip');
check(/not Ex Uno canon/i.test(await page.textContent('.intro-bar')) && /The Lifts/.test(await page.textContent('.intro-stage')), 'an act intro can be re-watched from the menu, with the fan-made label');
await page.click('#intro-skip'); await page.waitForSelector('.intro-row');
await page.click('#s-back'); await page.click('#s-log');
const entries = await page.locator('.entry').count();
check(entries > 0, "the ship's log lists the missions flown (" + entries + ')');
await page.click('#s-keep'); check(await page.locator('.kept').count() === 1, 'a copy of the story can be kept');
const was = await page.evaluate(() => { const c = JSON.parse(localStorage.getItem('exuno-noah.campaign.v1')); return [c.at, c.log.length, c.saved].join(); });
await page.evaluate(() => { const c = JSON.parse(localStorage.getItem('exuno-noah.campaign.v1')); c.saved += 5; localStorage.setItem('exuno-noah.campaign.v1', JSON.stringify(c)); });
await page.click('.recall'); await page.click('.recall'); await page.waitForSelector('#s-title');
check(await page.evaluate(() => { const c = JSON.parse(localStorage.getItem('exuno-noah.campaign.v1')); return [c.at, c.log.length, c.saved].join(); }) === was, 'and recalled as the story in progress');
const before = await page.evaluate(() => localStorage.getItem('exuno-noah.campaign.v1'));
await page.click('#s-title'); await page.click('#s-missions'); check(await page.locator('.mrow').count() === 25, 'missions can be opened from the title');
await page.keyboard.press('Escape'); await page.waitForSelector('#s-demo');
check(await page.isVisible('#s-fleet') && await page.locator('.mrow').count() === 0, 'Escape returns to the main menu from a sub-screen');
await page.click('#s-demo');
await page.waitForFunction(() => window.__np.state === 'flight'); await page.waitForTimeout(2500);
check(await page.isVisible('#demo') && await page.evaluate(() => window.__np.mission.time > 1), 'demo mode flies a mission by itself');
await page.screenshot({ path: join(OUT, 'demo.png') });
await page.keyboard.press('Enter'); await page.waitForSelector('#s-demo');
check(await page.evaluate(b => localStorage.getItem('exuno-noah.campaign.v1') === b, before), 'leaving the demo returns to the title and the saved story is untouched');
const names = await page.evaluate(() => Object.keys(localStorage));
check(names.every(n => n.startsWith('exuno-noah.')), 'everything stored uses the game\'s own names');

// sound: the score and the loudest cue really reach the output
const heard = await page.evaluate(async () => {
  const s = window.__np.sound; s.start(); s.setMuted(false);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const peak = async ms => { let m = 0; const t = performance.now(); while (performance.now() - t < ms) { m = Math.max(m, s.level()); await wait(15); } return m; };
  await wait(2500); const bed = await peak(500); s.boom(true); const boom = await peak(1500);
  return { running: s.ctx.state === 'running', bed, boom };
});
if (heard.running) { check(heard.bed > 0.003, 'the score is audible (level ' + heard.bed.toFixed(3) + ')'); check(heard.boom > heard.bed * 1.5, 'an explosion is louder than the score (level ' + heard.boom.toFixed(3) + ')'); }
else console.log('  note  this browser would not start sound, so sound was not checked');
check(errors.length === 0, 'no errors in the browser console' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
check(asked.length === 0, 'the page asked for nothing outside its own folder' + (asked.length ? ': ' + asked.slice(0, 3).join(' ') : ''));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
