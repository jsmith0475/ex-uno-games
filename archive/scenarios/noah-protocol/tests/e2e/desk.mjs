// The Noah Protocol: browser check of the single-file dossier desk.
//   node scenarios/noah-protocol/tools/bundle.mjs --page desk
//   PW=<node_modules folder holding playwright or playwright-core> node scenarios/noah-protocol/tests/e2e/desk.mjs [desk.html]
//   (in the container: PW=/opt/node-tools/node_modules; DESK_CHROME=<path> to use another Chrome binary)
// Opens the bundle from disk (file://) on a phone (390x844, touch) and a desktop (1440x900) and checks: no page
// errors; the briefing; a case on the desk with choices; approve stamps and joins the line; a record check costs six
// hours; the clock runs, holds on Space and changes rate on 1/2; Left/Right and mouse back/forward step cases; a
// card stops the clock and an answer resumes it; save and Continue; choices that come back (a follow-up card or
// case); the end report and what came back; no sideways overflow on the
// phone and the tab bar switches panels; the fiction notes are on screen; the practice run from start to finish; the
// optional flying moment (the card, the flight screen on a phone, thrusters, guidance, a scripted good approach, keys);
// sound (the mute toggle works and is remembered; audio starts on the first tap; stamps sound), the epilogue at the
// end, and Past runs on the briefing after a reload, with Replay starting that seed.
// Pictures go to DESK_SHOTS.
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
  await p.goto('file://' + page0 + '?' + q + (/whatsnew=/.test(q) ? '' : '&whatsnew=0')); await p.waitForTimeout(400);
  return { ctx, p };
}
const st = p => p.evaluate(() => window.__desk.state());
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name + '.png') });
const vis = (p, sel) => p.$eval(sel, n => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(n).display !== 'none'; }).catch(() => false);

// ------------------------------------------------------------ phone
const { ctx, p } = await open({ width: 390, height: 844 });
ok(await p.$('[data-action="new-run"]') !== null && await p.$('[data-action="continue"]') === null, 'phone: fresh browser offers New run only');
ok((await p.textContent('.dk-title-screen')).includes('not an official Ex Uno release'), 'title menu carries the fiction note');
ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'phone: title menu has no sideways overflow');
for (const [action, kind, words] of [['how', 'how', /review officer/], ['world', 'world', /Human Remnant/], ['about', 'about', /unofficial, fan-made/], ['whatsnew', 'whatsnew', /practice run/]]) {
  await p.tap(`[data-action="${action}"]`); await p.waitForTimeout(100);
  const pg = await st(p);
  ok(pg.dialog === kind && words.test(await p.textContent('.dk-veil')), `title menu: ${action} opens its page`);
  await p.tap(kind === 'whatsnew' ? '[data-action="wn-done"]' : '[data-action="back"]'); await p.waitForTimeout(100);
  ok((await st(p)).dialog === 'title', `title menu: back from ${action}`);
}
await shot(p, 'phone-1-title');
await p.tap('[data-action="new-run"]'); await p.waitForTimeout(300);
await p.evaluate(() => window.__desk.setSpeed(0));
let s = await st(p);
ok(s.dialog === null && s.pending >= 2, `phone: run started with ${s.pending} cases on the desk`);
ok(await vis(p, '.dk-dossier') && (await p.$$('.dk-option')).length >= 2, 'phone: a dossier with at least two choices');
let snd = await p.evaluate(() => window.__desk.sound());
ok(!snd.available || (snd.ctx !== 'none' && !snd.muted && snd.room), `phone: the first tap starts the audio and the room tone (${snd.available ? snd.ctx : 'no Web Audio'})`);
const sb = await p.$eval('[data-action="sound"]', n => { const r = n.getBoundingClientRect(); return { on: n.getAttribute('aria-pressed'), label: n.getAttribute('aria-label'), w: r.width, h: r.height, right: r.right }; });
ok(sb.on === 'true' && sb.label === 'Sound' && sb.w >= 44 && sb.h >= 44 && sb.right <= 390, 'phone: a Sound toggle in the header, on by default, at least 44 px');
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
ok((await p.evaluate(() => window.__desk.sound())).counts.approve >= 1, 'phone: approving plays the approve stamp');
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

// mute, remembered across a reload
await p.tap('[data-action="sound"]'); await p.waitForTimeout(100);
snd = await p.evaluate(() => window.__desk.sound());
ok(snd.muted && await p.getAttribute('[data-action="sound"]', 'aria-pressed') === 'false' && await p.evaluate(() => localStorage.getItem('noah-protocol:desk:sound')) === 'off', 'phone: the Sound toggle mutes');
await shot(p, 'phone-5d-muted');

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
ok(await p.getAttribute('[data-action="sound"]', 'aria-pressed') === 'false' && (await p.evaluate(() => window.__desk.sound())).muted, 'phone: mute is remembered after a reload');
await p.tap('[data-action="sound"]'); await p.waitForTimeout(100);
ok(!(await p.evaluate(() => window.__desk.sound())).muted && await p.evaluate(() => localStorage.getItem('noah-protocol:desk:sound')) === 'on', 'phone: the Sound toggle turns it back on');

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
const epi = await p.$eval('.dk-epilogue', n => ({ y: n.getBoundingClientRect().top, label: n.querySelector('.dk-epilogue-label').textContent, text: n.querySelector('.dk-epilogue-text').textContent })).catch(() => null);
const listY = await p.$eval('.dk-end .dk-needs', n => n.getBoundingClientRect().top).catch(() => 0);
const nSent = epi ? epi.text.split(/(?<=[.])\s+/).length : 0;
ok(epi && nSent >= 3 && nSent <= 6 && epi.y < listY && !/\u2014/.test(epi.text), `phone: the report opens with an epilogue (${epi ? epi.label : 'none'}, ${nSent} sentences) above the lists`);
ok((await p.evaluate(() => window.__desk.sound())).counts.end === 1, 'phone: the end of the run plays its sting once');
await shot(p, 'phone-6-end');

// the finished run is in Past runs after a reload (without ?seed, so a new run would get a random seed), and
// Replay starts its seed
await p.goto('file://' + page0 + '?whatsnew=0'); await p.waitForTimeout(400);
const hist = await p.evaluate(() => window.__desk.history());
ok(hist.length === 1 && hist[0].seed === 7 && await vis(p, '.dk-runs .dk-run[data-seed="7"]') && await p.$('[data-action="continue"]') === null,
  `phone: the finished run is in Past runs after a reload (${hist.length ? hist[0].label + ', saved ' + hist[0].saved + ' of ' + hist[0].seats : 'none'})`);
await p.$eval('.dk-runs', n => n.scrollIntoView());
await shot(p, 'phone-7-past-runs');
const rb = await p.$eval('[data-action="replay"]', n => { const r = n.getBoundingClientRect(); return { w: r.width, h: r.height, right: r.right }; });
ok(rb.h >= 44 && rb.w >= 44 && rb.right <= 390 && await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'phone: Past runs fit the phone, Replay at least 44 px');
await p.tap('[data-action="replay"][data-seed="7"]'); await p.waitForTimeout(300);
s = await st(p);
const rd = await p.evaluate(() => { const d = window.__desk.desk(); return { seed: d.seed, ended: d.ended, decided: d.dossiers.filter(x => x.status !== 'pending').length }; });
ok(rd.seed === 7 && !rd.ended && rd.decided === 0 && s.dialog === null && s.pending >= 2, 'phone: Replay starts that seed from the beginning');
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
  ok((await tp.evaluate(() => window.__desk.history())).length === 0, 'practice: not recorded in Past runs');
  await tp.tap('[data-action="practice-done"]'); await tp.waitForTimeout(200);
  ts = await st(tp);
  ok(ts.tut === null && !(await vis(tp, '.dk-coach')) && ts.pending >= 2 && !tp.isClosed(), 'practice: Start a real run begins a normal run');
  await tp.reload(); await tp.waitForTimeout(300);
  ok(!(await tp.$eval('[data-action="practice"]', n => n.classList.contains('primary'))), 'practice: after finishing, practice is no longer the first choice');
  await T.ctx.close();
}

// ------------------------------------------------------------ the optional flying moment (phone)
{
  const F = await open({ width: 390, height: 844 }, 'seed=7');
  const fp = F.p;
  await fp.tap('[data-action="new-run"]'); await fp.waitForTimeout(200);
  await fp.evaluate(() => window.__desk.setSpeed(0));
  ok(await fp.evaluate(() => window.__desk.forceApproach('escort')) === 'approach', 'approach: a lift reaching its ship raises the approach card');
  let fs = await st(fp);
  ok(fs.dialog === 'card' && fs.card === 'approach', 'approach: the card holds the clock');
  const cardText = await fp.textContent('.dk-event');
  ok(/Fly the approach yourself/.test(cardText) && /Let guidance dock it/.test(cardText) && /chance the lift is lost/.test(cardText), 'approach: the card states the stakes, risk included');
  ok(await fp.$eval('[data-action="card-option"]', n => n.dataset.option) === 'guidance', 'approach: guidance is the first choice');
  await shot(fp, 'flight-1-card');
  await fp.tap('[data-action="card-option"][data-option="fly"]'); await fp.waitForTimeout(400);
  fs = await st(fp);
  ok(fs.dialog === 'flight' && fs.flight && !fs.flight.done && await vis(fp, '.dk-fl-canvas'), 'approach: the flight screen opens on the phone');
  ok(await fp.evaluate(() => document.documentElement.scrollWidth) <= 390 && await fp.$eval('.dk-flight', n => n.getBoundingClientRect().right <= 390), 'approach: no sideways overflow');
  const small = await fp.$$eval('.dk-flight button', bs => bs.filter(b => { const r = b.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).length);
  ok(small === 0, 'approach: every flight button is at least 44 px');
  ok(/Clohessy-Wiltshire/.test(await fp.textContent('.dk-flight')) && /demo defaults/.test(await fp.textContent('.dk-flight')), 'approach: the screen says what is real and what is a demo default');
  const tOnCard = fs.t;
  await shot(fp, 'flight-2-start');
  const f0 = (await st(fp)).flight;
  const hold = async (sel, ms) => { await fp.dispatchEvent(sel, 'pointerdown', { pointerId: 1, isPrimary: true, button: 0 }); await fp.waitForTimeout(ms); await fp.dispatchEvent(sel, 'pointerup', { pointerId: 1, isPrimary: true, button: 0 }); };
  await hold('[data-action="thrust"][data-axis="y"][data-dir="1"]', 900);
  const f1 = (await st(fp)).flight;
  ok(f1.fuel < f0.fuel - 0.2 && f1.closing > f0.closing + 0.2, `approach: holding Pro burns fuel (${f0.fuel.toFixed(2)} -> ${f1.fuel.toFixed(2)} m/s) and closes faster (${f0.closing.toFixed(2)} -> ${f1.closing.toFixed(2)})`);
  const r0 = await fp.textContent('.dk-fl-reads');
  await hold('[data-action="thrust"][data-axis="x"][data-dir="-1"]', 500);
  await fp.waitForTimeout(100);
  const f2 = (await st(fp)).flight;
  ok(f2.fuel < f1.fuel && await fp.textContent('.dk-fl-reads') !== r0, 'approach: radial thrust changes the readouts');
  await shot(fp, 'flight-3-thrust');
  ok((await st(fp)).t === tOnCard, 'approach: the desk clock stays held while flying');
  await fp.tap('[data-action="fl-guidance"]'); await fp.waitForTimeout(200);
  fs = await st(fp);
  ok(fs.dialog === null && fs.card === null && fs.flight === null && fs.speed > 0, 'approach: Hand it to guidance closes it and the clock runs');
  ok(await fp.evaluate(() => window.__desk.desk().log.some(l => /guidance flew the approach/.test(l.text))), 'approach: guidance docked it as before');
  await fp.evaluate(() => window.__desk.setSpeed(0));
  // A scripted good approach docks, and the fuel it saved is a seat on the craft's next lift.
  ok(await fp.evaluate(() => window.__desk.forceApproach('final')) === 'approach', 'approach: a second approach card');
  const depId = await fp.evaluate(() => window.__desk.desk().card.depId);
  await fp.tap('[data-action="card-option"][data-option="fly"]'); await fp.waitForTimeout(200);
  await fp.evaluate(() => window.__desk.flyAuto(false)); await fp.waitForTimeout(2500);
  await shot(fp, 'flight-4-autopilot');
  await fp.evaluate(() => window.__desk.flyAuto(true)); await fp.waitForTimeout(300);
  fs = await st(fp);
  ok(fs.flight && fs.flight.outcome === 'docked' && /Docked at/.test(await fp.textContent('.dk-fl-status')), 'approach: a scripted good approach docks');
  await shot(fp, 'flight-5-docked');
  await fp.tap('[data-action="fl-continue"]'); await fp.waitForTimeout(200);
  fs = await st(fp);
  const craft = await fp.evaluate(id => { const d = window.__desk.desk(); const dep = d.departures.find(x => x.id === id); return { r: dep.approach.result, seat: (d.craft.find(c => c.id === dep.craftId).flSeat || 0) + d.departures.filter(x => x.craftId === dep.craftId && x.flSeat).length }; }, depId);
  ok(fs.dialog === null && craft.r === 'docked' && craft.seat >= 1, 'approach: docking well saves a seat for the craft\'s next lift');
  await F.ctx.close();
}

// ------------------------------------------------------------ startup: What's New, then the title menu
{
  const W = await open({ width: 390, height: 844 }, 'seed=7');
  const wp = W.p;
  await wp.goto('file://' + page0 + '?seed=7'); await wp.waitForTimeout(400);
  let ws = await st(wp);
  ok(ws.dialog === 'whatsnew' && (await wp.$$('.dk-wn-entry')).length >= 5, "startup: a first visit opens What's New");
  await shot(wp, 'startup-1-whatsnew');
  await wp.tap('[data-action="wn-done"]'); await wp.waitForTimeout(150);
  ok((await st(wp)).dialog === 'title', 'startup: Got it goes to the title menu');
  await wp.reload(); await wp.waitForTimeout(400);
  ok((await st(wp)).dialog === 'title', "startup: once seen, What's New stays away and the game opens on the title menu");
  await wp.evaluate(() => localStorage.setItem('noah-protocol:whatsnew:v1', 'deeper-cases')); await wp.reload(); await wp.waitForTimeout(400);
  const newer = await wp.evaluate(() => [...document.querySelectorAll('.dk-wn-entry')].findIndex(n => n.dataset.entry === 'deeper-cases'));
  const veilText = await wp.textContent('.dk-veil');
  ok((await st(wp)).dialog === 'whatsnew' && newer >= 4 && (await wp.$$('.dk-wn-entry.new')).length === newer && veilText.includes(newer + ' new since'), 'startup: a returning player sees what is new marked New');
  await W.ctx.close();
}

// ------------------------------------------------------------ desktop
const D = await open({ width: 1440, height: 900 }, 'seed=11');
await D.p.click('[data-action="new-run"]'); await D.p.waitForTimeout(300);
{
  await D.p.evaluate(() => window.__desk.setSpeed(1)); await D.p.waitForTimeout(600);
  await D.p.click('[data-action="menu"]'); await D.p.waitForTimeout(150);
  const m = await st(D.p); const t0 = m.t; await D.p.waitForTimeout(500);
  ok(m.dialog === 'title' && m.speed === 0 && (await st(D.p)).t === t0 && await vis(D.p, '[data-action="continue"]'), 'desktop: Menu holds the clock and shows the title with Continue');
  await D.p.click('[data-action="continue"]'); await D.p.waitForTimeout(150);
  const c = await st(D.p);
  ok(c.dialog === null && c.speed === 1 && Math.abs(c.t - t0) < 30, 'desktop: Continue from the title picks the run up where it was');
}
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
await D.p.evaluate(() => window.__desk.setSpeed(0));
await D.p.evaluate(() => window.__desk.forceApproach('fault'));
await D.p.click('[data-action="card-option"][data-option="fly"]'); await D.p.waitForTimeout(200);
const k0 = (await st(D.p)).flight;
await D.p.keyboard.down('ArrowRight'); await D.p.waitForTimeout(600); await D.p.keyboard.up('ArrowRight');
await D.p.keyboard.down('w'); await D.p.waitForTimeout(300); await D.p.keyboard.up('w');
const k1 = (await st(D.p)).flight;
ok(k1.fuel < k0.fuel - 0.2 && k1.closing > k0.closing, 'desktop: arrow keys and WASD fire the thrusters');
await shot(D.p, 'desktop-2-flight');
await D.p.keyboard.press('g'); await D.p.waitForTimeout(150);
ok((await st(D.p)).dialog === null, 'desktop: G hands it to guidance');
await D.ctx.close();

// ------------------------------------------------------------ handling: a steady desk, the phone header, menus
{
  const H = await open({ width: 390, height: 844 }, 'seed=11');
  await H.p.click('[data-action="new-run"]'); await H.p.waitForTimeout(200);
  // While the clock runs the open case must stay the same element: no flash, and a tap in progress lands.
  const steady = await H.p.evaluate(async () => {
    const a = document.querySelector('.dk-dossier'), b = document.querySelector('[data-action="choose"]'), t = document.querySelector('.dk-tray-tab');
    const due0 = document.querySelector('.dk-due').textContent, t0 = window.__desk.state().t;
    await new Promise(r => setTimeout(r, 2600));
    return { same: a === document.querySelector('.dk-dossier') && b === document.querySelector('[data-action="choose"]') && t === document.querySelector('.dk-tray-tab'),
      ran: window.__desk.state().t > t0 + 200, due: due0 !== document.querySelector('.dk-due').textContent };
  });
  ok(steady.ran && steady.same, 'handling: the open case and its buttons are not redrawn while the clock runs');
  ok(steady.due, 'handling: the time left on the case still counts down');
  // A slow tap (finger down, the clock moves on, finger up) still decides the case.
  const q0 = (await st(H.p)).queue;
  const box = await H.p.$eval('[data-action="choose"][data-kind="approve"]', n => { n.scrollIntoView({ block: 'center' }); const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await H.p.mouse.move(box.x, box.y); await H.p.mouse.down(); await H.p.waitForTimeout(1300); await H.p.mouse.up(); await H.p.waitForTimeout(150);
  ok((await st(H.p)).queue > q0, 'handling: a slow tap on Approve still lands');
  await H.p.evaluate(() => window.__desk.setSpeed(0));
  // The phone header: every tally item on one line each, inside the screen; the top strip reads in full.
  const head = await H.p.evaluate(() => {
    const items = [...document.querySelectorAll('.dk-tally-item')].map(n => { const r = n.getBoundingClientRect(); return { h: r.height, right: r.right, left: r.left, text: n.textContent }; });
    const bar = [...document.querySelectorAll('.dk-classbar span')].find(n => getComputedStyle(n).display !== 'none');
    const br = bar.getBoundingClientRect(), pr = bar.parentElement.getBoundingClientRect();
    return { items, lineH: parseFloat(getComputedStyle(document.querySelector('.dk-tally')).lineHeight) || 16, bar: bar.textContent, barFits: br.left >= pr.left && br.right <= pr.right && bar.parentElement.scrollWidth <= bar.parentElement.clientWidth + 1 };
  });
  ok(head.items.length === 3 && head.items.every(i => i.h < 22 && i.left >= 0 && i.right <= 390), 'handling: the phone tally is three unbroken items inside the screen');
  ok(/UNOFFICIAL FAN-MADE PREVIEW/.test(head.bar) && head.barFits, 'handling: the top strip says "unofficial fan-made preview" in full on a phone');
  // Space is the clock even when a button still has focus from the last tap.
  await H.p.click('[data-action="speed"][data-speed="1"]');
  await H.p.keyboard.press('Space');
  ok((await st(H.p)).speed === 0, 'handling: Space holds the clock right after tapping a clock button');
  // A run in progress is not thrown away by one tap on New run.
  await H.p.click('[data-action="menu"]'); await H.p.waitForTimeout(150);
  const tBefore = await H.p.evaluate(() => window.__desk.desk().t);
  await H.p.click('[data-action="new-run"]'); await H.p.waitForTimeout(150);
  ok((await st(H.p)).dialog === 'confirm', 'menu: New run with a run in progress asks first');
  await H.p.click('[data-action="confirm-keep"]'); await H.p.waitForTimeout(150);
  ok((await st(H.p)).dialog === 'title' && await vis(H.p, '[data-action="continue"]'), 'menu: Keep my run goes back to the menu with Continue');
  await H.p.click('[data-action="continue"]'); await H.p.waitForTimeout(150);
  ok(Math.abs((await st(H.p)).t - tBefore) < 400 && (await st(H.p)).queue > q0, 'menu: the kept run is the same run');
  await H.p.click('[data-action="menu"]'); await H.p.click('[data-action="new-run"]'); await H.p.click('[data-action="confirm-new"]'); await H.p.waitForTimeout(200);
  s = await st(H.p);
  ok(s.dialog === null && s.queue === 0 && s.t < 3000, 'menu: Start a new run replaces it');
  // The practice run: leaving for the menu and coming back; a real run opens on the Desk tab.
  await H.p.click('[data-action="menu"]'); await H.p.click('[data-action="practice"]'); await H.p.waitForTimeout(150);
  await H.p.click('[data-action="coach-next"]'); await H.p.waitForTimeout(150);
  await H.p.click('[data-action="tab"][data-tab="line"]');
  await H.p.click('[data-action="menu"]'); await H.p.waitForTimeout(150);
  ok(await vis(H.p, '[data-action="resume-practice"]'), 'practice: the menu offers the way back to the practice run');
  await H.p.click('[data-action="resume-practice"]'); await H.p.waitForTimeout(150);
  s = await st(H.p);
  ok(s.dialog === null && s.tut === 'approve' && s.pending === 1, 'practice: Back to the practice run returns to the same step');
  await H.p.click('[data-action="practice-skip"]'); await H.p.waitForTimeout(150);
  ok((await st(H.p)).dialog === 'confirm', 'practice: leaving for a real run asks before replacing a run in progress');
  await H.p.click('[data-action="confirm-new"]'); await H.p.waitForTimeout(200);
  ok(await H.p.evaluate(() => document.querySelector('.dk-root').dataset.tab) === 'desk' && await vis(H.p, '.dk-dossier'), 'handling: a new run opens on the Desk tab with its first case in view');
  await H.ctx.close();

  // A phone held sideways: the page scrolls as one sheet and the choices can be reached.
  const L = await open({ width: 844, height: 390 }, 'seed=11');
  await L.p.click('[data-action="new-run"]'); await L.p.waitForTimeout(200);
  await L.p.evaluate(() => window.__desk.setSpeed(0));
  const reach = await L.p.evaluate(() => {
    const b = document.querySelector('[data-action="choose"]'); b.scrollIntoView({ block: 'center' });
    const r = b.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { tall: document.documentElement.scrollHeight > innerHeight, hit: !!top && (top === b || b.contains(top)), h: r.height };
  });
  ok(reach.tall && reach.hit && reach.h >= 40, 'handling: on a phone held sideways the page scrolls and the choices can be tapped');
  await shot(L.p, 'phone-sideways');
  await L.ctx.close();
}

// ------------------------------------------------------------ the demo tour
{
  const M = await open({ width: 390, height: 844 }, 'fast=1');
  await M.p.evaluate(() => { localStorage.setItem('noah-protocol:desk:v1', 'SENTINEL'); });
  await M.p.reload(); await M.p.waitForTimeout(300);
  ok(await vis(M.p, '[data-action="demo"]'), 'demo: the title menu offers the Demo tour');
  await M.p.click('[data-action="demo"]'); await M.p.waitForTimeout(200);
  let m = await st(M.p);
  ok(m.demo === 'intro' && m.dialog === null && /Kourou, January 2097/.test(await M.p.textContent('.dk-coach-text')), 'demo: it starts on the desk with a caption');
  const seenSteps = new Set(); let pressed = false, stamped = false;
  for (let i = 0; i < 400; i++) {
    m = await st(M.p); if (m.demo) seenSteps.add(m.demo);
    pressed = pressed || !!(await M.p.$('[data-demo-press="yes"]'));
    stamped = stamped || !!(await M.p.$('.dk-stamp'));
    if (m.dialog === 'end') break;
    await M.p.waitForTimeout(60);
  }
  ok(['intro', 'read', 'approve', 'check', 'decide', 'lifts', 'lapse'].every(x => seenSteps.has(x)), 'demo: it goes through every step (' + [...seenSteps].join(', ') + ')');
  ok(pressed && stamped, 'demo: it shows buttons being pressed and a stamp');
  ok(m.dialog === 'end' && m.ended && /stand-in officer played this run/.test(await M.p.textContent('.dk-end')) && await vis(M.p, '.dk-epilogue'), 'demo: it ends on the real end report, marked as the demo');
  const kept = await M.p.evaluate(() => ({ save: localStorage.getItem('noah-protocol:desk:v1'), hist: localStorage.getItem('noah-protocol:desk:history:v1'), prac: localStorage.getItem('noah-protocol:desk:practised') }));
  ok(kept.save === 'SENTINEL' && kept.hist === null && kept.prac === null, 'demo: the saved run, past runs and practice flag on this browser are untouched');
  await shot(M.p, 'demo-end');
  await M.p.click('[data-action="end-menu"]'); await M.p.waitForTimeout(200);
  ok((await st(M.p)).dialog === 'title' && await M.p.evaluate(() => window.__desk.desk() === null), 'demo: Main menu goes back to the title and drops the demo desk');
  await M.p.click('[data-action="demo"]'); await M.p.waitForTimeout(300);
  await M.p.click('[data-action="demo-stop"]'); await M.p.waitForTimeout(200);
  ok((await st(M.p)).dialog === 'title' && await M.p.evaluate(() => localStorage.getItem('noah-protocol:desk:v1')) === 'SENTINEL', 'demo: Stop the demo goes back to the title, save untouched');
  await M.ctx.close();
  const U = await open({ width: 1440, height: 900 }, 'demo=1&fast=1');
  ok((await st(U.p)).demo !== null, 'demo: ?demo=1 starts the tour as the page loads');
  await U.ctx.close();
}

await browser.close();
ok(errs.length === 0, 'no page errors or console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
console.log(`\n${checks - problems.length}/${checks} checks passed`);
process.exit(problems.length ? 1 : 0);
