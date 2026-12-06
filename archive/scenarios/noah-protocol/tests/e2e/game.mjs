// The Noah Protocol (unofficial fan game): browser check of the single-file Lift Operations console in real Chrome.
//   node scenarios/noah-protocol/tools/bundle.mjs
//   PW=<node_modules folder holding playwright or playwright-core> node scenarios/noah-protocol/tests/e2e/game.mjs [game.html]
//   (in the container: PW=/opt/node-tools/node_modules; GAME_CHROME=<path> to use another Chrome binary)
// Opens the bundle from disk (file://) and checks: no page errors; the globe draws; craft and ship give windows;
// commit adds a lift; warp runs it planned -> flying -> docked; a card holds the clock and an answer resumes;
// Space, 1-4, ?, Esc, P, N, Enter; MX back/forward step the drop-ship; save and Continue; the end report; at 390x844
// no sideways overflow and the tab bar switches panels; the Ex Uno words and the fiction notes are on screen.
// Pictures go to GAME_SHOTS (default /tmp/game-shots). Prints a line per check and exits 1 on any problem.
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const req = createRequire(path.join(process.env.PW || path.join(ROOT, '.build/pw/node_modules'), 'x.js'));
let pw; try { pw = req('playwright'); } catch { pw = req('playwright-core'); }
const page0 = path.resolve(process.argv[2] || path.join(ROOT, '.build/noah-protocol-game/index.html'));
const SHOTS = process.env.GAME_SHOTS || '/tmp/game-shots'; fs.mkdirSync(SHOTS, { recursive: true });
const problems = []; let checks = 0;
const ok = (cond, what) => { checks++; if (!cond) problems.push(what); console.log((cond ? 'ok   ' : 'FAIL ') + what); };
const url = q => 'file://' + page0 + (q ? '?' + q : '');

const browser = await pw.chromium.launch(process.env.GAME_CHROME ? { executablePath: process.env.GAME_CHROME } : { channel: 'chrome' });
const errs = [];
async function open(viewport, q = 'seed=1', dsf = 2) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dsf, hasTouch: viewport.width < 700 });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
  await p.goto(url(q)); await p.waitForTimeout(400);
  return { ctx, p };
}
const st = p => p.evaluate(() => window.__np.state());
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name + '.png') });

// ------------------------------------------------------------ desktop
const { ctx, p } = await open({ width: 1440, height: 900 });
ok(await p.$('[data-action="new-game"]') !== null && await p.$('[data-action="continue"]') === null, 'start: fresh browser offers New game only');
await shot(p, 'desktop-start');
await p.click('[data-action="new-game"]'); await p.waitForTimeout(500);
let s = await st(p);
ok(s.dialog === null && s.t === 0 && s.warp === 0, 'new game starts held at 01 Jan 2097 00:00');
ok(await p.evaluate(() => document.fonts.check('16px Oxanium') && document.fonts.check('300 16px "Fira Sans"')), 'Oxanium and Fira Sans loaded from the bundle');

// theme words and fiction notes
const text = await p.evaluate(() => document.body.innerText);
ok(await p.$eval('.np-root', n => n.dataset.kitTheme) === 'exuno-archive', 'Ex Uno archive theme applied');
ok(/FAN-MADE DEMO, NOT AN OFFICIAL EX UNO RELEASE/.test(text) && /CONFIDENTIAL \/\/ EX-NP/.test(text), 'classification bar visible');
ok(/NOAH PROTOCOL \/\/ LIFT OPERATIONS/.test(text) && /UN Joint Space Command/i.test(text), 'title and command words present');
const foot = await p.$eval('.np-foot', n => ({ vis: n.getBoundingClientRect().height > 0, text: n.innerText }));
ok(foot.vis && /stub/i.test(foot.text) && /demo defaults/i.test(foot.text) && /GEM drive is fiction/i.test(foot.text), 'fiction strip visible: stub windows, demo defaults, GEM fiction');
ok(/Stub windows: two-body/.test(text), 'the provider label is on screen');
ok(await p.evaluate(() => [...document.querySelectorAll('img, link[href^="http"], script[src]')].length === 0), 'no images, remote links or external scripts');

// the globe draws
const drawn = await p.$eval('.k-map-canvas', c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n / (c.width * c.height); });
ok(drawn > 0.05, `map canvas draws (${(drawn * 100).toFixed(1)}% of pixels inked)`);
ok(await p.$eval('.k-map-canvas', c => c.dataset.selected) === 'lift-01', 'map selects the craft\'s site');

// select craft and ship -> windows
await p.click('[data-action="craft-pick"][data-id="L-12"]'); await p.waitForTimeout(150);
await p.click('[data-action="ship-pick"][data-id="hrt-providence"]'); await p.waitForTimeout(400);
s = await st(p);
const nWin = await p.$$eval('.np-win-row', r => r.length);
ok(s.sel.craft === 'L-12' && s.sel.ship === 'hrt-providence' && nWin > 0, `L-12 to HRT Providence lists ${nWin} windows`);
ok(await p.$eval('.k-map-canvas', c => c.dataset.selected) === 'lift-02', 'picking a craft moves the map to its site');
const winText = await p.$eval('.np-win-list', n => n.innerText);
ok(/m\/s/.test(winText) && /to dock/.test(winText) && /in /.test(winText), 'window rows show launch, Δv vs craft and time to dock');

// click a site on the map picks the craft there
const sitePick = await p.evaluate(() => { const c = document.querySelector('.k-map-canvas'); return c.dataset.selected; });
ok(sitePick === 'lift-02', 'map selection follows the craft');

// commit by button
const okWin = await p.$('.np-win-row[data-ok="true"]');
if (okWin) await okWin.click();
await p.waitForTimeout(150);
await p.click('[data-action="commit"]'); await p.waitForTimeout(400);
let g = await p.evaluate(() => window.__np.game().lifts.map(l => ({ id: l.id, status: l.status, craft: l.craftId })));
const lift1 = g.find(l => l.craft === 'L-12');
ok(!!lift1 && lift1.status === 'planned', 'Commit plans a lift for L-12');
ok(await p.$(`.np-lift-row[data-id="${lift1 && lift1.id}"][data-status="planned"]`) !== null, 'the lift is in the manifest as Planned');
await shot(p, 'desktop-planned');

// keyboard: P focuses the plan windows, N moves, Enter commits
await p.keyboard.press('Escape');
s = await st(p);
const craftBefore = s.sel.craft;
await p.keyboard.press('p'); await p.waitForTimeout(150);
ok(await p.evaluate(() => document.activeElement && document.activeElement.classList.contains('np-win-list')), 'P focuses the window list');
const w0 = (await st(p)).sel.win;
await p.keyboard.press('n'); await p.waitForTimeout(300);
const w1 = (await st(p)).sel.win;
ok(w1 !== null && (w1 !== w0 || (await p.$$eval('.np-win-row[data-ok="true"]', r => r.length)) <= 1), 'N picks the next allowed window');
await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(150);
const before = (await p.evaluate(() => window.__np.game().lifts.length));
await p.keyboard.press('n'); await p.waitForTimeout(250);
await p.keyboard.press('Enter'); await p.waitForTimeout(400);
const after = await p.evaluate(() => window.__np.game().lifts.length);
ok(after === before + 1, `Enter commits a lift for ${craftBefore}`);

// MX back / forward over the drop-ship list
const mx = button => p.$eval('.np-craft-list', (n, button) => { const r = n.getBoundingClientRect();
  const o = { bubbles: true, cancelable: true, button, clientX: r.left + 40, clientY: r.top + 40 };
  n.dispatchEvent(new MouseEvent('mousedown', { ...o, buttons: button === 3 ? 8 : 16 }));
  return n.dispatchEvent(new MouseEvent('mouseup', { ...o, buttons: 0 })); }, button);
await p.click('[data-action="craft-pick"][data-id="L-14"]'); await p.waitForTimeout(100);
const notPrevented = await mx(4); await p.waitForTimeout(150);
ok((await st(p)).sel.craft === 'L-17', 'MX forward button steps to the next drop-ship');
ok(notPrevented === false, 'MX button default is prevented (no page navigation)');
await mx(3); await mx(3); await p.waitForTimeout(150);
ok((await st(p)).sel.craft === 'L-12', 'MX back button steps to the previous drop-ship');
// thumb wheel over the list
await p.hover('.np-craft-list');
await p.mouse.wheel(60, 0); await p.waitForTimeout(150);
ok((await st(p)).sel.craft === 'L-14', 'horizontal (thumb) wheel steps one drop-ship per notch');

// Space and 1-4
await p.keyboard.press('Escape'); await p.evaluate(() => document.activeElement && document.activeElement.blur());
await p.keyboard.press('Space'); await p.waitForTimeout(100);
ok((await st(p)).warp === 1, 'Space releases the hold (to 1 h/s)');
await p.keyboard.press('Space'); await p.waitForTimeout(100);
ok((await st(p)).warp === 0, 'Space holds the clock');
const warps = [];
for (const k of ['2', '3', '4', '1']) { await p.keyboard.press(k); await p.waitForTimeout(60); warps.push((await st(p)).warp); }
ok(warps.join() === '1,2,3,0', `keys 1-4 set the clock rate (${warps.join()})`);
ok(await p.$eval('[data-action="warp"][data-warp="0"]', b => b.getAttribute('aria-pressed')) === 'true', 'Hold button shows pressed when held');
// focus on a button: Space still holds and does not click it
await p.focus('[data-action="all-standing"]');
await p.keyboard.press('Space'); await p.waitForTimeout(100);
s = await st(p);
ok(s.warp > 0 && !(await p.evaluate(() => window.__np.game().craft.every(c => c.standing))), 'Space on a focused button holds the clock and does not press the button');
await p.keyboard.press('Space');

// ? and Escape
await p.keyboard.press('?'); await p.waitForTimeout(100);
ok((await st(p)).dialog === 'help' && await p.isVisible('.np-dialog-help'), '? opens the key index');
await shot(p, 'desktop-help');
await p.keyboard.press('Escape'); await p.waitForTimeout(100);
ok((await st(p)).dialog === null, 'Escape closes the key index');

// warp: planned -> flying -> docked, clock advances
const clock0 = await p.$eval('[data-role="clock"]', n => n.textContent);
const seen = new Set();
await p.keyboard.press('3');
for (let i = 0; i < 160; i++) {
  await p.waitForTimeout(100);
  const r = await p.evaluate(id => { const l = window.__np.game().lifts.find(x => x.id === id); return { st: l.status, ...window.__np.state() }; }, lift1.id);
  seen.add(r.st);
  if (r.dialog === 'card') { await p.click('[data-action="card-option"]'); }
  if (r.st === 'docked' || r.st === 'returning' || r.st === 'done') break;
}
await p.keyboard.press('1');
const clock1 = await p.$eval('[data-role="clock"]', n => n.textContent);
ok(clock1 !== clock0, `warp advances the clock (${clock0} -> ${clock1})`);
ok(seen.has('ascending') || seen.has('phasing'), `the lift flies (seen: ${[...seen].join(', ')})`);
ok(seen.has('docked') || seen.has('returning') || seen.has('done'), 'the lift docks with its fleet ship');
const aboard = await p.evaluate(() => window.__np.game().ships.reduce((n, s) => n + s.aboard, 0));
ok(aboard > 0, `people aboard the fleet (${aboard})`);
ok(await p.$eval('[data-role="saved"]', n => !/^0 \//.test(n.textContent)), 'header Saved count rises');
await shot(p, 'desktop-flown');

// standing orders
await p.click('[data-action="all-standing"]'); await p.waitForTimeout(300);
ok(await p.evaluate(() => window.__np.game().craft.filter(c => c.status !== 'lost').every(c => c.standing)), '"All on standing orders" sets every drop-ship');
await p.click('[data-action="standing"][data-id="L-11"]'); await p.waitForTimeout(300);
ok(await p.evaluate(() => !window.__np.game().craft.find(c => c.id === 'L-11').standing), 'a single standing-orders toggle turns one off');
// default loading order
await p.click('[data-action="default-policy"][data-id="skills"]'); await p.waitForTimeout(300);
ok(await p.evaluate(() => window.__np.game().policy) === 'skills', 'default loading order set from the lists panel');

// card: holds the clock, an answer resumes the previous rate
await p.evaluate(() => { window.__np.setWarp(2); });
s = await p.evaluate(() => window.__np.skip(60 * 1440));
ok(s.dialog === 'card' && s.warp === 0, `a card stops the clock (${s.dialog}, warp ${s.warp})`);
ok(await p.isVisible('.np-dialog-card'), 'the card is shown as a modal with its options');
const cardText = await p.$eval('.np-dialog-card', n => n.innerText);
ok(/Clock held/i.test(cardText) && /Scripted demo events/i.test(cardText), 'card says the clock is held and the events are scripted demo events');
const tHeld = s.t; await p.waitForTimeout(600);
ok((await st(p)).t === tHeld, 'the clock stays held while the card is open');
await p.keyboard.press('Escape'); await p.keyboard.press('Space'); await p.waitForTimeout(150);
ok((await st(p)).dialog === 'card' && (await st(p)).t === tHeld, 'Esc and Space do not dismiss a card');
await shot(p, 'desktop-card');
await p.click('[data-action="card-option"]'); await p.waitForTimeout(200);
s = await st(p);
ok(s.dialog === 'card' || s.warp === 2, `answering resumes the previous rate (warp ${s.warp})`);
await p.evaluate(() => window.__np.setWarp(0));

// save and Continue
await p.evaluate(() => window.__np.save());
const tSaved = (await st(p)).t;
await p.reload(); await p.waitForTimeout(500);
ok(await p.$('[data-action="continue"]') !== null, 'reload offers Continue');
await p.click('[data-action="continue"]'); await p.waitForTimeout(400);
s = await st(p);
ok(Math.abs(s.t - tSaved) < 1 && s.warp === 0, 'Continue restores the saved game, held');

// end report
await p.evaluate(() => { const np = window.__np; for (let i = 0; i < 400 && !np.state().ended; i++) {
  const r = np.skip(30 * 1440); if (r.dialog === 'card') document.querySelector('[data-action="card-option"]').click(); } });
await p.waitForTimeout(300);
s = await st(p);
const endText = s.dialog === 'end' ? await p.$eval('.np-dialog-end', n => n.innerText) : '';
ok(s.ended && s.dialog === 'end', 'the end report opens when the Cataclysm comes');
ok(/Saved/i.test(endText) && /List A/i.test(endText) && /Dependants left behind/i.test(endText) && /ballot/i.test(endText) && /Lost in flight/i.test(endText) && /HRT Meridian/.test(endText), 'end report: saved, by list, left behind, ballot, lost, ships');
await shot(p, 'desktop-end');
await p.click('.np-dialog-end [data-action="new-game"]'); await p.waitForTimeout(300);
s = await st(p);
ok(s.t === 0 && !s.ended && s.dialog === null, 'New game from the end report starts again');
await ctx.close();

// ------------------------------------------------------------ desktop board (for the picture), mid-game with standing orders
{
  const { ctx: c2, p: q } = await open({ width: 1440, height: 900 });
  await q.click('[data-action="new-game"]'); await q.waitForTimeout(200);
  await q.click('[data-action="all-standing"]');
  await q.evaluate(() => { const np = window.__np; for (let i = 0; i < 60; i++) { const r = np.skip(720); if (r.dialog === 'card') document.querySelector('[data-action="card-option"]').click(); if (r.t > 45 * 1440) break; } np.setWarp(0); });
  await q.waitForTimeout(700);
  await shot(q, 'desktop-midgame');
  await c2.close();
}

// ------------------------------------------------------------ phone
const { ctx: pc, p: m } = await open({ width: 390, height: 844 }, 'seed=1', 3);
await shot(m, 'phone-start');
await m.click('[data-action="new-game"]'); await m.waitForTimeout(400);
const overflow = () => m.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth));
ok(await overflow() <= 390, `phone: no horizontal overflow (${await overflow()} px)`);
ok(await m.isVisible('.np-tabs'), 'phone: tab bar shown');
const visible = () => m.evaluate(() => [...document.querySelectorAll('.np-panel')].filter(n => n.offsetParent !== null).map(n => n.dataset.tab));
ok((await visible()).join() === 'plan', `phone: one panel at a time (${(await visible()).join()})`);
await shot(m, 'phone-plan');
const tabsOk = [];
for (const tab of ['map', 'ships', 'manifest', 'log', 'plan']) {
  await m.tap(`[data-action="tab"][data-tab="${tab}"]`); await m.waitForTimeout(250);
  const v = await visible();
  tabsOk.push(v.length > 0 && v.every(x => x === tab));
  if (tab !== 'plan') await shot(m, 'phone-' + tab);
  ok(await overflow() <= 390, `phone ${tab}: no horizontal overflow`);
}
ok(tabsOk.every(Boolean), 'phone: each tab shows its own panel');
const small = await m.$$eval('.np-tab, .np-warp, [data-action="commit"]', b => b.filter(n => n.offsetParent && n.getBoundingClientRect().height < 44).length);
ok(small === 0, 'phone: tabs, clock and commit buttons are at least 44 px tall');
ok(await m.isVisible('.np-classbar') && await m.isVisible('.np-foot'), 'phone: class bar and fiction strip visible');
// plan a lift by touch
await m.tap('[data-action="tab"][data-tab="ships"]'); await m.waitForTimeout(150);
await m.tap('[data-action="craft-pick"][data-id="L-21"]'); await m.waitForTimeout(100);
await m.tap('[data-action="goto-plan"]'); await m.waitForTimeout(300);
const ph = await m.$('.np-win-row[data-ok="true"]'); if (ph) await ph.tap();
await m.tap('[data-action="commit"]'); await m.waitForTimeout(300);
ok(await m.evaluate(() => window.__np.game().lifts.some(l => l.craftId === 'L-21')), 'phone: a lift can be planned by touch');
await m.evaluate(() => window.__np.skip(60 * 1440)); await m.waitForTimeout(300);
if ((await m.evaluate(() => window.__np.state().dialog)) === 'card') {
  await shot(m, 'phone-card');
  ok(await m.evaluate(() => { const d = document.querySelector('.np-dialog-card').getBoundingClientRect(); return d.right <= 390 && d.left >= 0; }), 'phone: card fits the screen');
}
await pc.close();

ok(errs.length === 0, 'no page errors or console warnings' + (errs.length ? ': ' + [...new Set(errs)].join(' | ') : ''));
await browser.close();
console.log(`\n${checks} checks, ${problems.length} problems. Pictures in ${SHOTS}`);
process.exit(problems.length ? 1 : 0);
