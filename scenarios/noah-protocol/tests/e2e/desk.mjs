// The Noah Protocol (private demo): browser check of the single-file dossier desk.
//   node scenarios/noah-protocol/tools/bundle.mjs --page desk
//   PW=<node_modules folder holding playwright or playwright-core> node scenarios/noah-protocol/tests/e2e/desk.mjs [desk.html]
//   (in the container: PW=/opt/node-tools/node_modules; DESK_CHROME=<path> to use another Chrome binary)
// Opens the bundle from disk (file://) on a phone (390x844, touch) and a desktop (1440x900) and checks: no page
// errors; the briefing; a case on the desk with choices; approve stamps and joins the line; a record check costs six
// hours; the clock runs, holds on Space and changes rate on 1/2; Left/Right and mouse back/forward step cases; a
// card stops the clock and an answer resumes it; save and Continue; choices that come back (a follow-up card or
// case); the end report and what came back; no sideways overflow on the
// phone and the tab bar switches panels; the fiction notes are on screen; the practice run from start to finish. Pictures go to DESK_SHOTS.
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const req = createRequire(path.join(process.env.PW || path.join(ROOT, '.build/pw/node_modules'), 'x.js'));
let pw; try { pw = req('playwright'); } catch { pw = req('playwright-core'); }
const page0 = path.resolve(process.argv[2] || path.join(ROOT, '.build/noah-protocol-desk/index.html'));
const SHOTS = process.env.DESK_SHOTS || '/tmp/desk-shots'; fs.mkdirSync(SHOTS, { recursive: true });
const DSF = Number(process.env.DESK_DSF || 1);
const problems = []; let checks = 0;
const ok = (cond, what) => { checks++; if (!cond) problems.push(what); console.log((cond ? 'ok   ' : 'FAIL ') + what); };

const browser = await pw.chromium.launch(process.env.DESK_CHROME ? { executablePath: process.env.DESK_CHROME } : {});
const errs = [];
async function open(viewport, q = 'seed=7', ctx0) {
  const ctx = ctx0 || await browser.newContext({ viewport, deviceScaleFactor: DSF, hasTouch: viewport.width < 700 });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + page0 + '?' + q); await p.waitForTimeout(400);
  return { ctx, p };
}
const st = p => p.evaluate(() => window.__desk.state());
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name + '.png') });
const vis = (p, sel) => p.$eval(sel, n => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(n).display !== 'none'; }).catch(() => false);

// ------------------------------------------------------------ phone
const { ctx, p } = await open({ width: 390, height: 844 });
ok(await p.$('[data-action="new-run"]') !== null && await p.$('[data-action="continue"]') === null, 'phone: fresh browser offers New run only');
ok((await p.textContent('.dk-brief')).includes('not an official Ex Uno release'), 'briefing carries the fiction note');
await shot(p, 'phone-1-briefing');
await p.tap('[data-action="new-run"]'); await p.waitForTimeout(300);
await p.evaluate(() => window.__desk.setSpeed(0));
let s = await st(p);
ok(s.dialog === null && s.pending >= 2, `phone: run started with ${s.pending} cases on the desk`);
ok(await vis(p, '.dk-dossier') && (await p.$$('.dk-option')).length >= 2, 'phone: a dossier with at least two choices');
ok(/seat/.test(await p.textContent('.dk-strip')), 'phone: next lift shows its seats');
ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'phone: no sideways overflow');
await shot(p, 'phone-2-desk');

// the clock runs at 1x and holds
await p.evaluate(() => window.__desk.setSpeed(1));
const t0 = (await st(p)).t; await p.waitForTimeout(1500); const t1 = (await st(p)).t;
ok(t1 - t0 >= 100 && t1 - t0 <= 260, `phone: clock at 1x moved ${Math.round(t1 - t0)} game minutes in 1.5 s`);
await p.tap('[data-action="speed"][data-speed="0"]');
const t2 = (await st(p)).t; await p.waitForTimeout(600);
ok((await st(p)).t === t2, 'phone: Hold stops the clock');

// record check costs six hours
const before = (await st(p)).t;
if (await p.$('[data-action="check"]')) {
  await p.tap('[data-action="check"]'); await p.waitForTimeout(150);
  s = await st(p);
  ok(Math.abs(s.t - before - 360) < 1 || s.card, `phone: a record check took ${Math.round(s.t - before)} min of the clock`);
  ok(await vis(p, '.dk-check'), 'phone: the check result is on the card');
} else ok(false, 'phone: the first case offers a record check');

// approve: stamp, line grows
const q0 = (await st(p)).queue;
const id0 = (await st(p)).open;
await p.tap('.dk-option[data-kind="approve"]'); await p.waitForTimeout(120);
ok(await p.$('.dk-stamp') !== null, 'phone: approving stamps the case');
s = await st(p);
ok(s.queue > q0 && s.open !== id0, `phone: approved people joined the line (${q0} -> ${s.queue}) and the next case opened`);
await p.waitForTimeout(700);

// tabs
await p.tap('[data-action="tab"][data-tab="line"]'); await p.waitForTimeout(150);
ok(await vis(p, '.dk-line') && !(await vis(p, '.dk-desk')), 'phone: Lifts tab shows the lifts and the line');
ok(/delta-v/.test(await p.textContent('.dk-line')), 'phone: the lifts panel explains where seats come from');
await shot(p, 'phone-3-lifts');
await p.tap('[data-action="tab"][data-tab="log"]'); await p.waitForTimeout(150);
ok(await vis(p, '.dk-logp') && (await p.$$('.dk-log-row')).length > 0, 'phone: Log tab shows the site log');
await shot(p, 'phone-4-log');
await p.tap('[data-action="tab"][data-tab="desk"]'); await p.waitForTimeout(100);

// a card: run until the first requisition
// (a follow-up card that comes first is answered with its first choice)
for (let i = 0; i < 200; i++) { s = await st(p); if (s.card === 'requisition' || s.ended) break; if (s.card) { await p.click('[data-action="card-option"]'); continue; } await p.evaluate(() => { const d = window.__desk.desk(); for (const x of d.dossiers.filter(x => x.status === 'pending')) window.__desk.open(x.id); window.__desk.skip(720); }); }
s = await st(p);
ok(s.card === 'requisition' && s.dialog === 'card', 'phone: the Navy requisition card opens and holds the clock');
await shot(p, 'phone-5-card');
const tc = s.t; await p.waitForTimeout(500);
ok((await st(p)).t === tc, 'phone: clock held under the card');
await p.tap('[data-action="card-option"][data-option="give"]'); await p.waitForTimeout(300);
s = await st(p);
ok(s.dialog === null && s.speed > 0, 'phone: answering the card resumes the clock');
await p.evaluate(() => window.__desk.setSpeed(0));

// save and continue
const tSave = (await st(p)).t;
await p.evaluate(() => window.__desk.setSpeed(0));
await p.waitForTimeout(100);
await p.reload(); await p.waitForTimeout(400);
ok(await p.$('[data-action="continue"]') !== null, 'phone: reload offers Continue');
await p.tap('[data-action="continue"]'); await p.waitForTimeout(200);
await p.evaluate(() => window.__desk.setSpeed(0));
s = await st(p);
ok(Math.abs(s.t - tSave) < 600, `phone: Continue picks up near the saved time (${Math.round(s.t - tSave)} min later)`);

// to the end; note any choice that came back (a follow-up card, or a case about an earlier one)
let fuCard = null, fuCase = null;
for (let i = 0; i < 400; i++) {
  s = await st(p); if (s.ended) break;
  if (s.card === 'followup' && !fuCard) { fuCard = await p.textContent('.dk-event h2'); await shot(p, 'phone-5b-followup-card'); }
  if (!fuCase) fuCase = await p.evaluate(() => { const x = window.__desk.desk().dossiers.find(x => x.followup && x.status === 'pending'); return x ? x.id : null; });
  if (fuCase && !(await p.$('.dk-dossier[data-followup="yes"]'))) { await p.evaluate(id => window.__desk.open(id), fuCase); if (await p.$('.dk-dossier[data-followup="yes"] .dk-about')) await shot(p, 'phone-5c-followup-case'); else fuCase = 'not shown'; }
  await p.evaluate(() => { const a = window.__desk, d = a.desk();
    if (d.card) { document.querySelector('[data-action="card-option"]').click(); return; }
    const x = d.dossiers.find(x => x.status === 'pending'); if (x) { a.open(x.id); a.choose(x.options[0].id); }
    a.skip(1440); });
}
await p.waitForTimeout(300);
s = await st(p);
ok(s.ended && s.dialog === 'end', 'phone: the run ends on 10 August with the report');
ok(s.followups > 0 && (fuCard || (fuCase && fuCase !== 'not shown')), `phone: choices came back during the run (${s.followups} follow-ups; card: ${fuCard || 'none'}; case: ${fuCase || 'none'})`);
ok(/What came back/.test(await p.textContent('.dk-end')), 'phone: the report lists what came back');
const endText = await p.textContent('.dk-end');
ok(/reached the fleet/.test(endText) && /Turned away/.test(endText) && /What the fleet asked/.test(endText), 'phone: the report names who was saved and who was left');
ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'phone: report fits without sideways overflow');
await shot(p, 'phone-6-end');
await ctx.close();

// ------------------------------------------------------------ practice run (phone)
{
  const T = await open({ width: 390, height: 844 });
  const tp = T.p;
  ok(await tp.$eval('[data-action="practice"]', n => n.classList.contains('primary')), 'practice: first choice on a fresh browser');
  await tp.tap('[data-action="practice"]'); await tp.waitForTimeout(200);
  let ts = await st(tp);
  ok(ts.tut === 'welcome' && await vis(tp, '.dk-coach') && ts.speed === 0, 'practice: coach strip shows, clock held');
  await shot(tp, 'practice-1-welcome');
  await tp.tap('[data-action="coach-next"]'); await tp.waitForTimeout(150);
  ts = await st(tp);
  ok(ts.tut === 'approve' && ts.pending === 1 && /nurse/.test(await tp.textContent('.dk-dossier')), 'practice: a nurse case to approve');
  await shot(tp, 'practice-2-approve');
  await tp.tap('.dk-option[data-kind="approve"]'); await tp.waitForTimeout(150);
  ts = await st(tp);
  ok(ts.tut === 'check' && ts.queue === 1, 'practice: approved, then asked to check a record');
  await tp.tap('[data-action="check"]'); await tp.waitForTimeout(150);
  ts = await st(tp);
  ok(ts.tut === 'judge' && /forged/.test(await tp.textContent('.dk-coach')), 'practice: the check finds the forgery');
  await shot(tp, 'practice-3-judge');
  await tp.tap('.dk-option[data-kind="deny"]'); await tp.waitForTimeout(150);
  ts = await st(tp);
  ok(ts.tut === 'household' && /Not without him/.test(await tp.textContent('.dk-dossier')), 'practice: a household case');
  await tp.tap('.dk-option[data-kind="approve"]'); await tp.waitForTimeout(150);
  ts = await st(tp);
  ok(ts.tut === 'exposure' && await vis(tp, '.dk-meter'), 'practice: the exposure case');
  await tp.tap('.dk-option[data-kind="approve"]'); await tp.waitForTimeout(150);
  ts = await st(tp);
  ok(ts.tut === 'lifts', 'practice: asked to look at the lifts');
  await shot(tp, 'practice-4-lifts');
  await tp.tap('[data-action="tab"][data-tab="line"]'); await tp.waitForTimeout(150);
  ts = await st(tp);
  ok(ts.tut === 'run' && ts.speed === 0, 'practice: opening Lifts moves on; clock still held');
  await tp.tap('[data-action="speed"][data-speed="1"]');
  for (let i = 0; i < 60; i++) { ts = await st(tp); if (ts.tut !== 'run') break; await tp.waitForTimeout(500); }
  ok(ts.tut === 'card' && ts.dialog === 'card', 'practice: the clock ran, a lift left, and the Navy card opened');
  await shot(tp, 'practice-5-card');
  await tp.tap('[data-action="card-option"][data-option="refuse"]'); await tp.waitForTimeout(150);
  ts = await st(tp);
  ok(ts.tut === 'end' && await vis(tp, '[data-action="practice-done"]'), 'practice: the closing note offers a real run');
  await shot(tp, 'practice-6-end');
  ok(await tp.evaluate(() => document.documentElement.scrollWidth) <= 390, 'practice: no sideways overflow');
  ok(await tp.evaluate(k => localStorage.getItem(k), 'noah-protocol:desk:v1') === null, 'practice: nothing saved');
  await tp.tap('[data-action="practice-done"]'); await tp.waitForTimeout(200);
  ts = await st(tp);
  ok(ts.tut === null && !(await vis(tp, '.dk-coach')) && ts.pending >= 2 && !tp.isClosed(), 'practice: Start a real run begins a normal run');
  await tp.reload(); await tp.waitForTimeout(300);
  ok(!(await tp.$eval('[data-action="practice"]', n => n.classList.contains('primary'))), 'practice: after finishing, practice is no longer the first choice');
  await T.ctx.close();
}

// ------------------------------------------------------------ desktop
const D = await open({ width: 1440, height: 900 }, 'seed=11');
await D.p.click('[data-action="new-run"]'); await D.p.waitForTimeout(300);
ok(await vis(D.p, '.dk-desk') && await vis(D.p, '.dk-line') && await vis(D.p, '.dk-logp') && !(await vis(D.p, '.dk-tabs')), 'desktop: desk, lifts and log side by side, no tab bar');
await D.p.keyboard.press('Space'); s = await st(D.p);
ok(s.speed === 0, 'desktop: Space holds the clock');
await D.p.keyboard.press('2'); s = await st(D.p);
ok(s.speed === 2, 'desktop: 2 sets the fast clock');
await D.p.keyboard.press('Space');
const firstOpen = (await st(D.p)).open;
await D.p.keyboard.press('ArrowRight'); s = await st(D.p);
ok(s.open !== firstOpen, 'desktop: Right steps to the next case');
await D.p.mouse.move(300, 500);
await D.p.dispatchEvent('.dk-root', 'mouseup', { button: 3 });
s = await st(D.p);
ok(s.open === firstOpen, 'desktop: mouse back button steps to the previous case');
await shot(D.p, 'desktop-1-desk');
await D.ctx.close();

await browser.close();
ok(errs.length === 0, 'no page errors or console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
console.log(`\n${checks - problems.length}/${checks} checks passed`);
process.exit(problems.length ? 1 : 0);
