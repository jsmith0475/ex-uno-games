// The Noah Protocol: browser check of the whole site as GitHub Pages serves it: Lift Operations at the root, the
// flight page under flight/, the review desk under desk/.
//   node tools/build-site.mjs
//   PW=<node_modules folder holding playwright or playwright-core> node scenarios/noah-protocol/tests/e2e/lifts.mjs [siteDir]
//   (in the container: PW=/opt/node-tools/node_modules; LIFTS_CHROME=<path> to use another Chrome binary;
//    LIFTS_FULL=1 also flies the chase and the whole lift on guidance, which takes several more minutes)
// Checks, on a phone (390x844, touch) and a desktop (1440x900): no page errors and no failed requests; the intro and
// the pad; locked lifts; the flight page opens the right lift with this game's look and none of the engine's own
// title; the brief; the touch strip and steering pads really move the lifter; the guidance button docks; the result
// comes back to the log and unlocks the chase; abort; a lift sent on guidance; a lost lifter; the end of the
// campaign; the manifest; the desk link; the flight page turns away a visit with no lift; nothing is written under
// the storage names Starwright uses on the same web origin. Pictures go to LIFTS_SHOTS.
import { createRequire } from 'node:module';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const req = createRequire(path.join(process.env.PW || path.join(ROOT, '.build/pw/node_modules'), 'x.js'));
let pw; try { pw = req('playwright'); } catch { pw = req('playwright-core'); }
const SITE = path.resolve(process.argv[2] || path.join(ROOT, '.build/site'));
const SHOTS = process.env.LIFTS_SHOTS || '/tmp/lifts-shots'; fs.mkdirSync(SHOTS, { recursive: true });
const FULL = process.env.LIFTS_FULL === '1';
const problems = []; let checks = 0;
const ok = (cond, what) => { checks++; if (!cond) problems.push(what); console.log((cond ? 'ok   ' : 'FAIL ') + what); };

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.txt': 'text/plain' };
const server = http.createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(SITE, p);
  if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); r.end('not found'); return; }
  r.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(r);
});
await new Promise(res => server.listen(0, '127.0.0.1', res));
const BASE = 'http://127.0.0.1:' + server.address().port + '/game/';   // a sub-path, like the Pages address
// (serve the site under /game/ so a link that climbs too far shows up as a 404)
server.removeAllListeners('request');
server.on('request', (q, r) => {
  const u = new URL(q.url, 'http://x');
  if (!u.pathname.startsWith('/game/')) { r.writeHead(404); r.end('outside the site'); return; }
  let p = decodeURIComponent(u.pathname.slice(5));
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(SITE, p);
  if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); r.end('not found'); return; }
  r.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(r);
});

const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(process.env.LIFTS_CHROME ? { executablePath: process.env.LIFTS_CHROME } : {}) });
const errs = [];
async function open(viewport) {
  const phone = viewport.width < 700;
  const ctx = await browser.newContext({ viewport, hasTouch: phone, isMobile: phone });
  const p = await ctx.newPage(); p.setDefaultTimeout(240000);
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/GL Driver|GPU stall|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  p.on('response', r => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
  await p.goto(BASE); await p.waitForSelector('.lf-root[data-view]');
  return { ctx, p };
}
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name + '.png') });
const hub = p => p.evaluate(() => JSON.parse(localStorage.getItem('exuno-np.campaign.v1') || 'null'));
const np = p => p.evaluate(() => { const s = window.__sw.app.np.state(); return { phase: s.phase, ended: s.ended && s.ended.outcome, brief: s.briefOpen, used: s.used, dist: s.facts && s.facts.distance, rel: s.facts && s.facts.relSpeed, assist: s.facts && s.facts.assist, throttle: s.facts && s.facts.throttle, rcs: s.facts && s.facts.rcs }; });
const flightReady = async p => { await p.waitForFunction(() => document.body.dataset.ready === '1' && window.__sw && window.__sw.app.np && window.__sw.app.np.state().started, null, { timeout: 240000 }); await p.waitForSelector('[data-np="brief"]'); };
const quick = (p, n = 20) => p.evaluate(k => { window.__sw.app.drawEvery = k; }, n);       // draw fewer frames: the sim keeps its pace
const hold = async (p, key, ms) => { await p.dispatchEvent(`[data-np-key="${key}"]`, 'pointerdown'); await p.waitForTimeout(ms); await p.dispatchEvent(`[data-np-key="${key}"]`, 'pointerup'); };
const ended = p => p.waitForFunction(() => !!window.__sw.app.np.state().ended, null, { timeout: 900000, polling: 500 });
const backToHub = async p => { await p.click('[data-np="return"]'); await p.waitForSelector('.lf-root[data-view]'); await p.waitForTimeout(300); };

// ------------------------------------------------------------ phone: the first lift, start to finish
const { ctx, p } = await open({ width: 390, height: 844 });
ok(await p.getAttribute('.lf-root', 'data-view') === 'intro', 'phone: a new player lands on the intro');
ok((await p.textContent('.lf-classbar')).includes('UNOFFICIAL FAN GAME'), 'the fan-game notice is on the first screen');
ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'phone: intro has no sideways overflow');
await shot(p, 'phone-1-intro');
await p.click('[data-lf="begin"]');
ok(await p.getAttribute('.lf-root', 'data-view') === 'pad', 'To the pad shows lift 01');
ok((await p.textContent('[data-lf="pad"] h1')).includes('Proving flight'), 'lift 01 is the empty proving flight');
ok(await p.isDisabled('[data-lf="fly-rendezvous"]') && await p.isDisabled('[data-lf="fly-lift"]') && !(await p.isDisabled('[data-lf="fly-dock"]')), 'only the final approach is open at first');
ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'phone: pad has no sideways overflow');
await shot(p, 'phone-2-pad');
await p.click('[data-lf="about"]');
ok((await p.textContent('[data-lf="about-box"]')).includes('one tenth'), 'About says the flights are at reduced scale');
await p.click('[data-lf="about-close"]');
await p.click('[data-lf="whatsnew"]');
ok((await p.textContent('[data-lf="whatsnew-box"]')).length > 200, "What's new lists the updates");
await p.click('[data-lf="whatsnew-close"]');

await p.click('[data-lf="fly-dock"]');
await flightReady(p);
ok(/\/game\/flight\/\?np=dock&lift=1&seats=0/.test(p.url()), 'Fly it opens the flight page for lift 1');
ok(await p.evaluate(() => document.body.classList.contains('np') && document.body.classList.contains('np-touch')), 'the flight page wears this game\'s look, with touch controls on a phone');
ok(!(await p.evaluate(() => document.body.innerText)).includes('Starwright'), 'nothing on the flight page names the engine\'s own game');
ok((await p.textContent('[data-np="brief"]')).includes('Final approach') && (await p.textContent('[data-np="brief"]')).includes('proving flight'), 'the brief names the lift and the empty cabin');
await shot(p, 'phone-3-brief');
await p.click('[data-np="begin"]');
await p.waitForTimeout(600);
let s = await np(p);
ok(s.phase === 'close' && s.dist > 100 && s.dist < 140, 'the lifter starts about 120 m from the ship: ' + Math.round(s.dist) + ' m');
ok(await p.isVisible('[data-np="guide"]') && (await p.textContent('[data-np="guide"]')).includes('dock'), 'the guidance button offers to dock');
ok(await p.isVisible('.np-strip') && !(await p.isVisible('.np-pads')) || await p.isVisible('.np-pads'), 'the control strip is on screen');
if (!(await p.isVisible('.np-pads'))) await p.click('[data-np="pads"]');
ok(await p.isVisible('[data-np-key="fwd"]') && await p.isVisible('[data-np-key="up"]'), 'Steer shows the turn and thruster pads');
ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'phone: flight page has no sideways overflow');
await shot(p, 'phone-4-flight');
await quick(p, 6);
await hold(p, 'fwd', 2500);
await p.waitForTimeout(800);
const s2 = await np(p);
ok(s2.rel > 0.05, 'holding Fwd on the thruster pad moves the lifter: closing at ' + s2.rel.toFixed(2) + ' m/s');
await hold(p, 'full', 200); await p.waitForTimeout(400);
ok((await np(p)).throttle > 0.9, 'Full opens the throttle');
await hold(p, 'cut', 200); await p.waitForTimeout(400);
ok((await np(p)).throttle === 0, 'Cut closes it');
await hold(p, 'rcs', 150); await p.waitForTimeout(400);
ok((await np(p)).rcs === false, 'RCS toggles the thrusters');
await quick(p, 30);
await p.click('[data-np="guide"]');
await p.waitForTimeout(600);
s = await np(p);
ok(s.assist === 'dock' && s.used.dock === true, 'the guidance button starts the docking program');
ok((await p.textContent('[data-np="guide"]')).toLowerCase().includes('take over'), 'while guidance flies, the button hands control back');
await ended(p);
s = await np(p);
ok(s.ended === 'docked', 'guidance docks the lifter');
ok((await p.textContent('[data-np="end"]')).includes('Docked with HRT Meridian'), 'the result says so');
await shot(p, 'phone-5-docked');
await backToHub(p);
let c = await hub(p);
ok(c && c.flown === 1 && c.n === 2 && c.day === 21 && c.docks.dock === 1, 'back at Lift Operations the lift is in the log and the date moved three weeks');
ok(await p.getAttribute('[data-lf="banner"]', 'data-outcome') === 'docked', 'a banner reports the docking');
ok(!(await p.isDisabled('[data-lf="fly-rendezvous"]')) && await p.isDisabled('[data-lf="fly-lift"]'), 'the chase is now open, the whole lift not yet');
ok((await p.textContent('[data-lf="pad"] h1')).includes('40 people'), 'lift 02 carries 40 people');
await p.click('[data-lf="manifest"]');
ok(await p.$$eval('[data-lf="manifest-list"] li', n => n.length) === 40, 'the manifest lists the 40 people aboard');
await shot(p, 'phone-6-log');
ok(await p.evaluate(() => localStorage.getItem('exuno-np.flight.result.v1')) === null, 'the result is taken once');
ok(await p.evaluate(() => Object.keys(localStorage).every(k => !k.startsWith('starwright'))), 'nothing is stored under the names Starwright uses');

// abort: the people go back on the list
await p.click('[data-lf="fly-dock"]');
await flightReady(p);
ok((await p.textContent('[data-np="brief"]')).includes('40 people aboard'), 'the brief says who is aboard');
await p.click('[data-np="begin"]');
await p.click('[data-np="abort"]');
ok((await p.textContent('[data-np="abort-box"]')).includes('40 people'), 'Abort asks first and says what it costs');
await p.click('[data-np="abort-no"]');
ok((await np(p)).ended === null, 'Keep flying keeps flying');
await p.click('[data-np="abort"]'); await p.click('[data-np="abort-yes"]');
await p.waitForSelector('.lf-root[data-view]');
c = await hub(p);
ok(c.flown === 2 && c.delivered === 0 && c.lost === 0 && c.day === 30, 'an aborted lift loses nobody and nine days');
ok(await p.getAttribute('[data-lf="banner"]', 'data-outcome') === 'aborted', 'the banner says it was aborted');

// a lift on guidance, from the pad page
await p.click('[data-lf="guidance"]');
await p.click('[data-lf="guidance-yes"]');
c = await hub(p);
ok(c.flown === 3 && c.delivered === 30 && c.seatsCleared === 40, 'a lift sent on guidance delivers 30 of 40 and earns nothing');
await ctx.close();

// ------------------------------------------------------------ desktop
const d = await open({ width: 1440, height: 900 });
const q = d.p;
await q.click('[data-lf="begin"]');
await shot(q, 'desk-1-pad');
ok(await q.getAttribute('[data-lf="desk"]', 'href') === 'desk/', 'the review desk is linked from the header');
await q.click('[data-lf="fly-dock"]');
await flightReady(q);
ok(await q.evaluate(() => !document.body.classList.contains('np-touch')), 'desktop: the full instrument panel stays, no touch strip');
ok(!(await q.isVisible('.np-strip')), 'desktop: the touch strip is hidden');
await q.click('[data-np="begin"]');
await q.waitForTimeout(500);
ok(await q.isVisible('.np-card') && await q.isVisible('[data-np="guide"]'), 'desktop: the mission card and guidance button are on screen');
const over = await q.evaluate(() => { const a = document.querySelector('.np-col').getBoundingClientRect(), b = document.querySelector('.fl-tl').getBoundingClientRect(); return a.top < b.bottom - 1; });
ok(!over, 'desktop: the mission card sits below the clock and target, not over them');
await shot(q, 'desk-2-flight');
// by hand with the keyboard: thrust toward the ship, then let the latches do their work
await quick(q, 6);
await q.keyboard.down('KeyH'); await q.waitForTimeout(2500); await q.keyboard.up('KeyH');
await q.waitForTimeout(600);
ok((await np(q)).rel > 0.05, 'desktop: H thrusts toward the ship');
// a lost lifter: the campaign takes it as lost
await q.evaluate(() => window.__sw.app.np.finish('lost'));
ok((await q.textContent('[data-np="end"]')).includes('lost'), 'a lost lifter ends the flight with a plain statement');
await shot(q, 'desk-3-lost');
await backToHub(q);
c = await hub(q);
ok(c.flown === 1 && c.day === 42 && c.docks.dock === 0, 'a lost lifter costs six weeks');
ok(await q.isDisabled('[data-lf="fly-rendezvous"]'), 'and unlocks nothing');
// a stale or foreign result is ignored
await q.evaluate(() => localStorage.setItem('exuno-np.flight.result.v1', JSON.stringify({ mission: 'dock', lift: 99, outcome: 'docked', used: {} })));
await q.reload(); await q.waitForSelector('.lf-root[data-view]');
ok((await hub(q)).flown === 1, 'a result for another lift is not applied');
// watch mode records nothing
await q.click('[data-lf="watch"]');
await flightReady(q);
ok(/np=lift&auto=1/.test(q.url()) && (await q.textContent('[data-np="brief"]')).includes('Guidance flies this one'), 'Watch a lift opens the whole lift on guidance');
await q.click('[data-np="begin"]');
await quick(q, 30);
await q.waitForFunction(() => window.__sw.app.np.state().facts.assist === 'ascent', null, { timeout: 60000 });
ok(!(await q.isVisible('[data-np="guide"]')), 'watch mode has no guidance button to press');
await q.waitForFunction(() => window.__sw.app.np.state().facts.altitude > 300, null, { timeout: 240000 });
ok(true, 'watch mode lifts off by itself');
await shot(q, 'desk-4-watch');
if (FULL) {
  await ended(q);
  ok((await np(q)).ended === 'docked', 'watch mode flies from the pad to docking');
  await q.click('[data-np="return"]');
} else { await q.click('[data-np="abort"]'); await q.click('[data-np="abort-yes"]'); }
await q.waitForSelector('.lf-root[data-view]');
ok((await hub(q)).flown === 1, 'a watched lift changes nothing in the campaign');
// the flight page with no lift goes back to Lift Operations
await q.goto(BASE + 'flight/'); await q.waitForSelector('.lf-root[data-view]');
ok(q.url() === BASE, 'the flight page alone sends the visitor back to Lift Operations');
// the desk
await q.goto(BASE + 'desk/?whatsnew=0'); await q.waitForSelector('.dk-root');
ok((await q.textContent('body')).includes('Review Desk') || (await q.textContent('body')).toLowerCase().includes('review'), 'the review desk opens at desk/');
// the end of the campaign
await q.goto(BASE);
await q.waitForSelector('.lf-root[data-view]');
for (let i = 0; i < 12 && await q.$('[data-lf="guidance"]'); i++) { await q.click('[data-lf="guidance"]'); await q.click('[data-lf="guidance-yes"]'); }
ok(await q.getAttribute('.lf-root', 'data-view') === 'over', 'the campaign ends when the fleet leaves');
ok((await q.textContent('[data-lf="over"]')).includes('Aboard the fleet'), 'the end report counts who is aboard');
await shot(q, 'desk-5-over');
await q.click('[data-lf="again"]');
ok((await hub(q)).flown === 0, 'New campaign starts over');
await d.ctx.close();

ok(errs.length === 0, 'no page errors or failed requests' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
await browser.close(); server.close();
console.log(`\n${checks - problems.length}/${checks} checks passed`);
if (problems.length) { console.log('FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
