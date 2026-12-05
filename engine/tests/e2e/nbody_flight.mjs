// A whole flight from the start in n-body gravity (docs/NBODY_FLIGHT.md), as a player would fly it:
//   fresh profile → /?gravity=nbody&fps=1 → New Game (Gravity = N-body, sandbox) → launch the stock Pell Runner
//   from the pad → ascent assist to orbit around Verda → HUD osculating labels → map numeric path → target Pell,
//   "Plan: transfer to Pell" (the game's planner) → map "Refine node" (its message) → "Fly the next maneuver"
//   (the game's node execution) → time warp to Pell's sphere of influence → periapsis achieved vs promised →
//   the "Lagrange Point" scenario from the title screen → warp about 5 Pell orbits → drift from L4.
//
//   NODE_PATH=/opt/node-tools/node_modules node tests/e2e/nbody_flight.mjs     screenshots: $OUT (default /tmp/agent-flight)
//
// Honesty rules of this suite: every step says HOW it was done. "game control" = a real click / key press on the
// game's own UI. "script → game" = a script call into a game function the UI would call (world.setWarp for
// time warp, app.current.update(dt) to advance the game loop like the other e2e suites). "script read" = a read-only
// measurement. The script never edits vessel or world state to fake progress; a step that cannot be done is a problem.
// Any console error, page error or failed request fails the run.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startServer, loadPlaywright, CHROMIUM_ARGS } from './server.mjs';

const T0 = Date.now();
const { chromium } = await loadPlaywright();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.resolve(process.env.OUT || '/tmp/agent-flight');
fs.mkdirSync(OUT, { recursive: true });
const WHATSNEW_LATEST = (await import('../../js/ui/whatsnew.js')).RELEASES[0].id;

const problems = [], steps = [], numbers = {}, fpsLog = [], shots = [], consoleErrors = [], warnings = [];
let checks = 0;
function ok(cond, what) { checks++; if (!cond) { problems.push('FAILED: ' + what); console.log('  ✗ ' + what); } else console.log('  ✓ ' + what); return !!cond; }
function step(name, pass, how, detail = '') {
  steps.push({ name, pass: !!pass, how, detail });
  console.log(`  [${pass ? 'PASS' : 'FAIL'}] ${name}  (${how})${detail ? ' — ' + detail : ''}`);
  if (!pass) problems.push(`step failed: ${name}${detail ? ' — ' + detail : ''}`);
  return !!pass;
}
const km = m => (Number.isFinite(m) ? (m / 1000).toFixed(1) + ' km' : String(m));
// How far the periapsis at Pell may lie from what the refined node promises: after the executed burn, and on the map's
// preview. The burn is flown by update(0.05) steps from this script, with the page's own animation frames (dt clamped
// to 0.1 s by js/main.js) in between. The executor lights the engines one to two frames after the start it computes, so
// up to ~0.2 s late here; these transfers move the periapsis by 4 to 7 km per second of delay (tests/unit/
// nbody_targeting.test.js), i.e. up to ~1.4 km, and the targeting module measured 0.07 to 3.2 km over frame rates.
// 5 km holds all of that with room, and is still far below what the impulse model was off by (~30 to 100 km).
const PE_BOUND = 5000;   // m

// ---- browser: Google Chrome when installed, else Playwright's Chromium
const server = await startServer(ROOT);
const CHROME = [process.env.E2E_CHROME, '/usr/bin/google-chrome', '/opt/google/chrome/chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && fs.existsSync(p));
let browser, browserKind;
try { browser = await chromium.launch({ executablePath: CHROME || undefined, args: CHROMIUM_ARGS }); browserKind = CHROME ? 'Google Chrome (' + CHROME + ')' : 'Playwright Chromium'; }
catch (e) { console.log('Chrome failed to start (' + e.message.split('\n')[0] + '); using Playwright Chromium'); browser = await chromium.launch({ args: CHROMIUM_ARGS }); browserKind = 'Playwright Chromium'; }
const browserVersion = browser.version();
console.log(`browser: ${browserKind} ${browserVersion}, deviceScaleFactor 1, 1440×900, ${CHROMIUM_ARGS.length ? 'software GL (' + CHROMIUM_ARGS.join(' ') + ')' : 'the machine\'s own GPU'}`);

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
// fresh profile; the only thing seeded is the What's New "seen" key, so its pop-up stays out of the way (as nbody.mjs does)
await ctx.addInitScript(id => { if (!sessionStorage.getItem('__seeded')) { localStorage.setItem('starwright.whatsnew.v1', id); sessionStorage.setItem('__seeded', '1'); } }, WHATSNEW_LATEST);
const page = await ctx.newPage();
page.setDefaultTimeout(240000);
await page.addInitScript(() => { window.__toastLog = []; const start = () => new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { const list = n.matches && n.matches('.sw-toast') ? [n] : [...n.querySelectorAll('.sw-toast')]; for (const t of list) window.__toastLog.push(t.textContent); } }).observe(document.documentElement, { childList: true, subtree: true }); if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start); });
page.on('console', m => {
  if (m.type() === 'error') { const s = 'console error: ' + m.text() + ' @ ' + (m.location()?.url || ''); consoleErrors.push(s); console.log('  !! ' + s); }
  else if (m.type() === 'warning') warnings.push(m.text());
});
page.on('pageerror', e => { const s = 'page error: ' + (e.stack || e.message); consoleErrors.push(s); console.log('  !! ' + s); });
page.on('requestfailed', r => { if (!/^data:/.test(r.url())) { const s = 'request failed: ' + r.url(); consoleErrors.push(s); console.log('  !! ' + s); } });

const E = (fn, arg) => page.evaluate(fn, arg);
async function shot(name) {
  const p = path.join(OUT, `nbflight-${name}.png`);
  await page.waitForTimeout(800);
  try { await page.screenshot({ path: p, timeout: 240000 }); shots.push(p); console.log('  (screenshot ' + p + ')'); }
  catch (e) { console.log('  (screenshot ' + name + ' failed: ' + e.message.split('\n')[0] + ')'); }
}
async function waitScreen(name, timeout = 600000) {
  await page.waitForFunction(n => window.__sw && window.__sw.app.currentName === n && window.__sw.app.current, name, { timeout });
  await page.waitForTimeout(400);
}
/** The fps overlay (?fps=1) after letting the real render loop run on its own for a few seconds. */
async function fps(label) {
  await page.waitForTimeout(5000);
  const t = await E(() => { const n = document.querySelector('.sw-perf'); return n ? n.textContent : null; });
  const m = t && t.match(/([\d.]+) fps\s+frame ([\d.]+) ms\s+p95 ([\d.]+)/);
  const r = { label, fps: m ? +m[1] : null, frameMs: m ? +m[2] : null, p95: m ? +m[3] : null, raw: t ? t.split('\n')[0] : '(no overlay)' };
  fpsLog.push(r);
  console.log(`  fps [${label}]: ${r.raw}`);
  return r;
}
/** One update tick so a key edge is consumed even if the slow render loop has not come round yet. */
const tick = () => E(() => { const a = window.__sw.app; if (a.currentName === 'flight' && a.flight && !a.flight.paused) { a.current.update(0.02); a.input.endFrame(); } });
const key = async (code, hold = 60) => { await page.keyboard.down(code); await page.waitForTimeout(hold); await tick(); await page.keyboard.up(code); await page.waitForTimeout(30); await tick(); };
/**
 * Advance the game with the flight screen's own update(dt) (same path as the game loop: input → world.step → HUD),
 * as flight.mjs / interplanetary.mjs do. `until` is a JS expression over (w, v, f). `warp`: keep the highest time warp
 * the game allows (world.setWarp, the call the warp keys make). `track`: expression evaluated every step whose
 * numeric value is folded into window.__trk { min, max, last, n }.
 */
async function ff(sim, until = 'false', { dt = 0.05, warp = false, track = null, wallMax = 3.6e6 } = {}) {
  let left = sim, hit = false;
  const w0 = Date.now();
  while (left > 0 && !hit && Date.now() - w0 < wallMax) {
    const r = await E(({ budget, until, dt, warp, track }) => {
      const sw = window.__sw, app = sw.app, f = app.flight;
      const test = new Function('w', 'v', 'f', 'return (' + until + ');');
      const tr = track ? new Function('w', 'v', 'f', 'return (' + track + ');') : null;
      const K = window.__trk || (window.__trk = { min: Infinity, max: -Infinity, last: NaN, n: 0 });
      const t0 = performance.now(), u0 = sw.world.ut; let hit = false, n = 0;
      while (performance.now() - t0 < 500 && app.currentName === 'flight' && sw.world.ut - u0 < budget && n++ < 20000) {
        const w = sw.world;
        if (warp && w.warpIndex < w.maxWarpIndex()) w.setWarp(99);
        app.current.update(dt); app.input.endFrame();
        const v = w.active && !w.active.dead ? w.active : null;
        if (tr && v) { const x = tr(w, v, f); if (Number.isFinite(x)) { K.min = Math.min(K.min, x); K.max = Math.max(K.max, x); K.last = x; K.n++; } }
        if (test(w, v, f)) { hit = true; break; }
        if (f.paused) break;
      }
      if (warp && hit) sw.world.setWarp(0);
      return { adv: sw.world.ut - u0, hit, n, gone: app.currentName !== 'flight', paused: f.paused };
    }, { budget: left, until, dt, warp, track });
    hit = r.hit;
    if (r.gone || r.paused) break;
    left -= Math.max(r.adv, r.n ? dt * 0.5 : left);
  }
  // a warped stretch ends at 1x, hit or not (left at full warp, the game ran on at up to 10,000x behind the next steps:
  // the planned transfer burn's ignition time went by while the map was being set up)
  if (warp) await E(() => { if (window.__sw.world) window.__sw.world.setWarp(0); });
  return hit;
}
const resetTrack = () => E(() => { window.__trk = { min: Infinity, max: -Infinity, last: NaN, n: 0 }; });
const getTrack = () => E(() => window.__trk);
const st = () => E(() => {
  const w = window.__sw.world, f = window.__sw.app.flight, v = w && w.active;
  if (!v) return null;
  return { ut: w.ut, day: w.ut / 86400, body: v.body.id, sit: v.situation, ap: v.apoapsis, pe: v.periapsis, alt: v.altitude, vs: v.verticalSpeed, dv: v.deltaV, dead: v.dead, landed: v.landed,
    nodes: v.nodes.length, name: v.name, type: v.type, warp: w.warpIndex, assist: f.assist ? (f.assist.phase || 'on') : null, mapOpen: f.mapOpen, stage: v.stageIndex, parts: v.parts.size };
});
const toasts = () => E(() => [...new Set([...(window.__toastLog || []), ...[...document.querySelectorAll('.sw-toast')].map(n => n.textContent)])]);
const clearToasts = () => E(() => { if (window.__toastLog) window.__toastLog.length = 0; });
const mapDbg = () => E(() => window.__sw.app.flight && window.__sw.app.flight.map ? window.__sw.app.flight.map.debug() : null);
async function waitMap(test, ms = 90000) {
  let d = await mapDbg();
  for (const t0 = Date.now(); !(d && test(d)) && Date.now() - t0 < ms;) { await page.waitForTimeout(300); d = await mapDbg(); }
  return d && test(d) ? d : d;
}
async function setMap(open) {
  for (let i = 0; i < 3; i++) {
    if (!!(await E(() => window.__sw.app.flight.mapOpen)) === open) return true;
    await key('KeyM');
    await page.waitForFunction(o => !!window.__sw.app.flight.mapOpen === o, open, { timeout: 60000 }).catch(() => {});
  }
  return !!(await E(() => window.__sw.app.flight.mapOpen)) === open;
}
async function guide(open) {
  const isOpen = () => E(() => !!document.querySelector('[data-program]'));
  if ((await isOpen()) !== open) await page.click('[data-tool="guide"]');
  if (open) await page.waitForSelector('[data-program]', { timeout: 60000 });
  else await page.waitForFunction(() => !document.querySelector('[data-program]'), null, { timeout: 30000 }).catch(() => {});
}
async function program(id) {
  await guide(true);
  const sel = `[data-program="${id}"] [data-action="program"]`;
  if (!(await page.$(sel))) { await guide(false); return { clicked: false, offered: await E(() => window.__sw.app.flight.actions.programs().map(p => p.id + (p.ok ? '' : '(off: ' + p.why + ')'))) }; }
  await page.click(sel);
  await page.waitForTimeout(300);
  await guide(false);
  return { clicked: true };
}

let flightOk = false, inOrbit = false, planned = false, refined = false, executed = false;
try {
  // ============================================================== 1. new game in n-body gravity
  console.log('\n=== 1. New Game, Gravity = N-body ===');
  let tStage = Date.now();
  await page.goto(server.url + '?gravity=nbody&fps=1', { timeout: 240000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1' && window.__sw && window.__sw.app && window.__sw.app.currentName === 'title', null, { timeout: 240000 });
  ok(await E(() => !localStorage.getItem('starwright.save.v1')), 'fresh profile: no saved game');
  await shot('01-title');
  await page.click('.sw-menu [data-action="new"]');
  await page.waitForSelector('[data-role="gravity"] [data-gravity="nbody"]');
  await page.click('[data-gravity="nbody"]');
  await page.click('.sw-mode[data-mode="sandbox"]');
  const dlg = await E(() => ({ on: [...document.querySelectorAll('[data-gravity].on')].map(b => b.textContent), note: (document.querySelector('[data-role="gravity-note"]') || {}).textContent }));
  await shot('02-new-game-dialog');
  await page.click('.sw-modal-buttons [data-value="start"]');
  await waitScreen('hub');
  const car = await E(() => ({ g: window.__sw.app.career.gravity, mode: window.__sw.app.career.mode, saved: JSON.parse(localStorage.getItem('starwright.save.v1') || '{}').gravity }));
  step('New Game with Gravity = N-body (sandbox)', car.g === 'nbody' && car.saved === 'nbody', 'game control (clicks in the New Game dialog)', `dialog shows ${dlg.on.join()}, "${dlg.note}"; career.gravity=${car.g}, save gravity=${car.saved}, mode=${car.mode}`);
  await fps('hub');
  await shot('03-hub');

  // ============================================================== 2. launch a stock rocket from the pad
  console.log('\n=== 2. Launch the stock Pell Runner ===');
  await page.click('.sw-card[data-goto="launch"]');
  await page.waitForSelector('.sw-launch');
  await page.click('.sw-item[data-craft="Pell Runner"]');
  await page.click('[data-action="launch"]');
  await waitScreen('flight');
  await page.waitForTimeout(1500);
  let s = await st();
  const grav = await E(async () => ({ sys: (await import('/js/core/nbody/flight.js')).gravityMode((await import('/js/core/bodies.js')).SYSTEM), rails: window.__sw.world.trajectory && window.__sw.world.trajectory.kind }));
  step('Pell Runner on the pad in an n-body world', s && s.sit === 'prelaunch' && grav.sys === 'nbody' && grav.rails === 'nbody', 'game control (launch dialog)', `${s && s.name}, ${s && s.sit}, gravity ${grav.sys}, rails ${grav.rails}, ${Math.round(s.dv)} m/s Δv`);
  await fps('pad');
  await shot('04-pad');

  // ============================================================== 3. ascent to orbit with the game's ascent assist
  console.log('\n=== 3. Ascent to orbit (ascent assist) ===');
  await page.click('[data-tool="assist"]');
  const engaged = await E(() => !!window.__sw.app.flight.assist);
  await ff(3000, '!f.assist');
  await ff(2, 'false');
  s = await st();
  numbers.orbit = { ap: s.ap, pe: s.pe, body: s.body, sit: s.sit };
  inOrbit = s.body === 'verda' && s.sit === 'orbit' && s.pe > 70000 && !s.dead;
  step('Stable orbit around Verda', engaged && inOrbit, 'game control (Ascent assist toolbar button) + script → game (update loop advanced as in flight.mjs)', `Ap ${km(s.ap)} × Pe ${km(s.pe)} (osculating), ${s.sit} about ${s.body}, ${Math.round(s.dv)} m/s left, ${((Date.now() - tStage) / 60000).toFixed(1)} min wall`);
  // a stable orbit in n-body gravity: coast one orbit and look again
  if (inOrbit) {
    const P = await E(() => window.__sw.world.active.getOrbit(window.__sw.world.ut).period);
    await resetTrack();
    await ff(P * 1.05, 'false', { warp: true, track: 'v.altitude' });
    const tr = await getTrack(); s = await st();
    numbers.orbitAfterOne = { ap: s.ap, pe: s.pe, minAlt: tr.min, maxAlt: tr.max, period: P };
    step('Orbit stays up for a full revolution under time warp', s.sit === 'orbit' && tr.min > 70000, 'script → game (world.setWarp, the call the warp keys make)', `period ${(P / 60).toFixed(1)} min; altitude ${km(tr.min)}–${km(tr.max)}; now Ap ${km(s.ap)} × Pe ${km(s.pe)}`);
  }
  const hud = await E(() => [...document.querySelectorAll('[data-hud-osc]')].map(n => n.textContent));
  step('HUD labels the apsides osculating', hud.join('|') === 'Ap (osc.)|Pe (osc.)', 'script read (DOM)', hud.join(', ') || '(none)');
  await fps('orbit');
  await shot('05-orbit');

  // ============================================================== 4. map: numeric path
  console.log('\n=== 4. Map: numeric path ===');
  const mo = await setMap(true);
  let d = await waitMap(x => x.chains[0] && x.chains[0].numeric);
  const c0 = d && d.chains[0];
  step('Map open and draws a numeric path', mo && d && d.gravity === 'nbody' && c0 && c0.numeric && c0.points > 100, 'game control (M key) + script read (map.debug)', c0 ? `${c0.points} points, ${((c0.t1 - c0.t0) / 60).toFixed(1)} min horizon, map Ap ${km(c0.ap)} Pe ${km(c0.pe)}, osculating note ${await E(() => !!document.querySelector('[data-map="osculating"]'))}` : 'no chain');
  await fps('map');
  await shot('06-map-orbit');

  // ============================================================== 5. target Pell and plan the transfer
  console.log('\n=== 5. Target Pell, plan the transfer ===');
  if (!inOrbit) throw new Error('no orbit: the transfer cannot be planned');
  // select Pell on the map by clicking its marker, then "Set as target"
  await E(() => window.__sw.app.flight.map.focusInner && 0);
  let how = 'game control (click on Pell in the map, "Set as target")';
  await E(() => { const m = window.__sw.app.flight.map; m.focus('verda', { instant: true }); m.setView({ dist: 1.2e8, pitch: 1.3, yaw: 0.3 }); });
  await page.waitForTimeout(2500);
  d = await mapDbg();
  const pb = d && d.bodies && d.bodies.pell;
  if (pb && pb.visible) { await page.mouse.click(pb.x, pb.y); await page.waitForTimeout(800); }
  let sel = (await mapDbg()).selection;
  if (sel && sel.id === 'pell' && await page.$('[data-map="set-target"]:not(.sw-hidden)')) await page.click('[data-map="set-target"]');
  else {
    how = 'script → game (flight.actions.setTarget; clicking Pell on the map did not select it: ' + JSON.stringify({ pb, sel }) + ')';
    await E(async () => { const { SYSTEM } = await import('/js/core/bodies.js'); window.__sw.app.flight.actions.setTarget(SYSTEM.byId.pell); });
  }
  await page.waitForTimeout(500);
  d = await mapDbg();
  step('Pell is the navigation target', d.target && d.target.id === 'pell', how, JSON.stringify(d.target));
  if (/script/.test(how)) problems.push('note: target set by script fallback, not by clicking the map');
  await shot('07-map-target-pell');
  await setMap(false);
  await clearToasts();
  const pr = await program('transfer');
  await page.waitForTimeout(1500);
  s = await st();
  const planToast = (await toasts()).filter(t => /Transfer|Burn|Pell|planned/i.test(t));
  planned = pr.clicked && s.nodes >= 1;
  const node0 = await E(() => { const v = window.__sw.world.active, n = v.nodes[0]; return n ? { t: n.t, inS: n.t - window.__sw.world.ut, dv: { ...n.dv } } : null; });
  numbers.plan = { node: node0, toasts: planToast };
  step('Transfer to Pell planned by the game ("Plan: transfer to Pell")', planned, 'game control (Autopilot panel button)', pr.clicked ? `node in ${node0 && (node0.inS / 60).toFixed(1)} min, dv ${JSON.stringify(node0 && node0.dv)}; toasts: ${planToast.join(' | ')}` : 'not offered: ' + JSON.stringify(pr.offered));

  // ============================================================== 6. Refine node
  console.log('\n=== 6. Refine node ===');
  if (!planned) throw new Error('no node: nothing to refine');
  await setMap(true);
  await E(() => { const m = window.__sw.app.flight.map; m.focus(window.__sw.world.active, { instant: true }); m.setView({ dist: 2.5e7, pitch: 1.2 }); });
  await page.waitForTimeout(2500);
  let selHow = 'already selected by the plan';
  if (!(await E(() => !!window.__sw.app.flight.map.selectedNode))) {
    d = await mapDbg();
    const ns = d.nodeScreen && d.nodeScreen[0];
    if (ns && ns.visible) { await page.mouse.click(ns.x, ns.y); await page.waitForTimeout(800); selHow = 'game control (click on the node marker)'; }
    if (!(await E(() => !!window.__sw.app.flight.map.selectedNode))) {
      selHow = 'script → game (map.selectNode; the node marker click did not select it: ' + JSON.stringify(ns) + ')';
      await E(() => { const v = window.__sw.world.active; window.__sw.app.flight.map.selectNode(v.nodes[0]); });
    }
  }
  console.log('  node selection: ' + selHow);
  d = await waitMap(x => x.chains[1] && x.chains[1].numeric, 120000);
  const prev = d.chains[1];
  console.log('  node preview: ' + JSON.stringify(prev && { numeric: prev.numeric, points: prev.points, patches: prev.patches, lows: prev.lows }) + ' ' + JSON.stringify(d.nbody && d.nbody.previews));
  numbers.previewBefore = { lows: prev && prev.lows, previews: d.nbody && d.nbody.previews, previewMs: d.nbody && d.nbody.previewMs };
  await page.waitForSelector('[data-map="refine-node"]:not(.sw-hidden)', { timeout: 60000 });
  const afterBurnBefore = await E(() => (document.querySelector('.map-node .map-node-result') || {}).textContent || '');
  await shot('08-map-node-before-refine');
  const dvBefore = await E(() => ({ ...window.__sw.world.active.nodes[0].dv }));
  const tR = Date.now();
  const utClock = { plan: node0 && node0.t - node0.inS, refineClick: await E(() => window.__sw.world.ut), warpAtRefine: await E(() => window.__sw.world.warpIndex) };
  await page.click('[data-map="refine-node"]');
  await page.waitForFunction(() => { const n = document.querySelector('[data-map="refine-result"]'); return n && n.textContent.length > 0 && !/Refining/.test(document.querySelector('[data-map="refine-node"]').textContent); }, null, { timeout: 1200000 });
  const pc0 = await E(() => window.__sw.app.flight.map.debug().nbody.previewComputes);
  utClock.refineDone = await E(() => window.__sw.world.ut);
  const rf = await E(() => ({ msg: document.querySelector('[data-map="refine-result"]').textContent, st: window.__sw.app.flight.map.debug().nbody.refine, dv: { ...window.__sw.world.active.nodes[0].dv }, goal: window.__sw.world.active.nodes[0].goal || null }));
  // what the refined node promises: the game's own targeting evaluated read-only on a COPY of the node, goal included
  // (0 iterations: it aims at the goal the refine stored, node.goal, and reports what the burn as flown gives)
  const promise = await E(async () => {
    const T = await import('/js/core/nbody/targeting.js'); const { SYSTEM } = await import('/js/core/bodies.js');
    const w = window.__sw.world, v = w.active, n = v.nodes[0];
    const copy = { t: n.t, dv: { ...n.dv }, ...(n.goal ? { goal: { ...n.goal } } : {}) };
    const r = T.refineNode(v, copy, SYSTEM.byId.pell, { world: w, ut: w.ut, maxIter: 0 });
    return { converged: r.converged, miss: r.miss, reason: r.reason, goal: r.goal, storedGoal: n.goal ? { ...n.goal } : null, wanted: r.wanted, achieved: r.achieved,
      burn: r.burn, burnNote: r.burnNote, burnStart: r.burnStart, burnEnd: r.burnEnd, nodeT: n.t, ms: r.ms };
  });
  // the map's preview of the refined node (recomputed because the node changed): its lowest point at Pell, and the panel
  d = await waitMap(x => x.nbody && x.nbody.previewComputes > pc0 && x.chains[1] && x.chains[1].numeric, 120000);
  await page.waitForTimeout(600);
  rf.after = await E(() => (document.querySelector('.map-node .map-node-result') || {}).textContent || '');
  const pvLow = d.chains[1] && (d.chains[1].lows || []).find(l => l.body === 'pell');
  numbers.previewAfter = { lows: d.chains[1] && d.chains[1].lows, previews: d.nbody.previews, previewMs: d.nbody.previewMs, previewComputes: d.nbody.previewComputes, pellPe: pvLow ? pvLow.pe : NaN };
  console.log('  map preview after refine: ' + JSON.stringify(numbers.previewAfter));
  numbers.refine = { message: rf.msg, state: rf.st, dvBefore, dvAfter: rf.dv, panelBefore: afterBurnBefore, panelAfter: rf.after, wallS: (Date.now() - tR) / 1000, promise };
  refined = !!(rf.st && rf.st.converged);
  step('"Refine node" pressed and reported', /^(Converged in \d+ iterations?|Did not converge)/.test(rf.msg) && rf.st && (rf.st.converged ? /^Converged/.test(rf.msg) : /^Did not converge/.test(rf.msg)), 'game control (Refine node button)', `"${rf.msg}" in ${((Date.now() - tR) / 1000).toFixed(1)} s; dv ${JSON.stringify(dvBefore)} → ${JSON.stringify(rf.dv)}`);
  step('Refine node converged', refined, 'game control', JSON.stringify(rf.st));
  console.log('  promised by the refined node (script read, targeting.refineNode on a copy with its goal, 0 iterations): ' + JSON.stringify(promise));
  step('The refined node keeps its goal, and the promise is read against it', !!rf.goal && promise.goal === 'kept' && Number.isFinite(promise.wanted && promise.wanted.periapsis) && Math.abs(promise.wanted.periapsis - rf.goal.periapsis) < 1e-6,
    'script read (node.goal; targeting.refineNode on a copy)', `node.goal ${JSON.stringify(rf.goal)}; promise aims at ${km(promise.wanted && promise.wanted.periapsis)} (${promise.goal}), achieves ${km(promise.achieved && promise.achieved.periapsis)} with the burn ${promise.burn}`);
  {
    const promisedPe = promise.achieved && promise.achieved.periapsis, pp = numbers.previewAfter.pellPe, pf = numbers.previewAfter.previews && numbers.previewAfter.previews[0];
    numbers.previewAfter.diff = pp - promisedPe;
    step(`Map preview periapsis at Pell within ${PE_BOUND / 1000} km of the promise`, Number.isFinite(pp) && Number.isFinite(promisedPe) && Math.abs(pp - promisedPe) <= PE_BOUND && pf && pf.flown === true,
      'script read (map.debug: lowest point of the preview at Pell)', `preview ${km(pp)} (${pf && pf.flown ? 'burn as flown' : 'instant burn: ' + (pf && pf.note)}), promised ${km(promisedPe)}, difference ${km(pp - promisedPe)}; before the refine the preview showed ${km(((numbers.previewBefore.lows || []).find(l => l.body === 'pell') || {}).pe)}; preview ${(+numbers.previewAfter.previewMs).toFixed(1)} ms; panel "${rf.after}"`);
  }
  await shot('09-map-node-refined');
  await setMap(false);

  // ============================================================== 7. execute the burn
  console.log('\n=== 7. Fly the maneuver (the game\'s node execution) ===');
  utClock.flyClick = await E(() => window.__sw.world.ut);
  numbers.utClock = { ...utClock, nodeT: promise.nodeT, modelStart: promise.burnStart };
  console.log('  game clock (ut): ' + JSON.stringify(numbers.utClock) + (utClock.flyClick > promise.burnStart ? '  !! the planned ignition time has already passed' : ` (${(promise.burnStart - utClock.flyClick).toFixed(1)} s of game time before ignition)`));
  const ex = await program('node');
  const exEngaged = await E(() => !!window.__sw.app.flight.assist);
  const tB = Date.now();
  await resetTrack();
  await ff(4e5, '!f.assist', { track: 'v.thrust > 0 ? w.ut : NaN' });
  const ign = await getTrack();
  numbers.ignition = { firstThrustUt: ign.min, cutoffUt: ign.max, modelStart: promise.burnStart, modelEnd: promise.burnEnd, delay: ign.min - promise.burnStart, scriptDt: 0.05, rafDtMax: 0.1 };
  await ff(2, 'false');
  s = await st();
  executed = ex.clicked && exEngaged && s.nodes === 0 && !s.dead;
  numbers.afterBurn = { ap: s.ap, pe: s.pe, body: s.body, dvLeft: s.dv, nodes: s.nodes };
  step('Transfer burn flown to completion', executed, 'game control (Autopilot "Fly the next maneuver") + script → game (update loop)', `nodes left ${s.nodes}, Ap ${km(s.ap)}, ${Math.round(s.dv)} m/s left, ${((Date.now() - tB) / 60000).toFixed(1)} min wall`);
  await fps('after burn');
  await shot('10-after-burn');

  // ============================================================== 8. coast to Pell's sphere of influence
  console.log('\n=== 8. Time warp to Pell\'s sphere of influence ===');
  await setMap(true);
  d = await waitMap(x => x.chains[0] && x.chains[0].numeric, 60000);
  console.log('  map path after the burn: ' + JSON.stringify(d.chains[0] && { points: d.chains[0].points, patches: d.chains[0].patches }));
  await shot('11-map-after-burn');
  await setMap(false);
  const tC = Date.now();
  await clearToasts();
  const reached = await ff(30 * 86400, "v && v.body.id === 'pell'", { warp: true });
  await ff(1, 'false');
  s = await st();
  numbers.soi = { reached, body: s.body, day: s.day, peAtEntry: s.pe, alt: s.alt };
  step('Reached Pell\'s sphere of influence under time warp', reached && s.body === 'pell', 'script → game (world.setWarp + update loop)', `body ${s.body}, osculating Pe at entry ${km(s.pe)}, ${((Date.now() - tC) / 60000).toFixed(1)} min wall; toasts: ${(await toasts()).filter(t => /pull|sphere|warp/i.test(t)).join(' | ')}`);
  if (s.body === 'pell') {
    await shot('12-pell-soi');
    // coast through the periapsis; the closest point is sampled every step (and the osculating Pe there)
    await resetTrack();
    const passed = await ff(10 * 86400, "!v || v.dead || v.landed || v.body.id !== 'pell' || v.verticalSpeed > 0", { warp: true, track: 'v.altitude' });
    const tr = await getTrack(); const s2 = await st();
    numbers.pellPeriapsis = { sampledMinAlt: tr.min, osculatingPeAtPass: s2 && s2.pe, steps: tr.n, dead: s2 ? s2.dead : true, landed: s2 && s2.landed, body: s2 && s2.body };
    const promised = promise.achieved && Number.isFinite(promise.achieved.periapsis) ? promise.achieved.periapsis : (promise.wanted && promise.wanted.periapsis);
    numbers.pellPeriapsis.promised = promised;
    numbers.pellPeriapsis.wanted = promise.wanted && promise.wanted.periapsis;
    numbers.pellPeriapsis.diff = Number.isFinite(tr.min) && Number.isFinite(promised) ? tr.min - promised : NaN;
    numbers.pellPeriapsis.achieved = s2 && s2.pe;
    numbers.pellPeriapsis.diffOsc = s2 && Number.isFinite(promised) ? s2.pe - promised : NaN;
    step('Pell periapsis passed', passed && s2 && !s2.dead, 'script → game (world.setWarp + update loop) + script read', `achieved (lowest sampled altitude) ${km(tr.min)}, osculating Pe at the pass ${km(s2 && s2.pe)}; promised by refined node ${km(promised)} (wanted ${km(numbers.pellPeriapsis.wanted)}); lowest sample minus promise ${km(numbers.pellPeriapsis.diff)} (${tr.n} samples inside Pell's sphere of influence at full warp)`);
    // judged on the osculating periapsis just after the pass (the stop condition: first step with the vertical speed
    // positive): at full warp the altitude is sampled only a few times inside Pell's sphere of influence, so the lowest
    // sample can lie well above the true periapsis; the osculating one at the pass is the conic through the actual state
    step(`Pell periapsis achieved within ${PE_BOUND / 1000} km of the promise`, s2 && Number.isFinite(s2.pe) && Number.isFinite(promised) && Math.abs(s2.pe - promised) <= PE_BOUND,
      'script read (osculating Pe at the pass vs targeting promise)', `achieved ${km(s2 && s2.pe)} vs promised ${km(promised)} (wanted ${km(numbers.pellPeriapsis.wanted)}): ${km(numbers.pellPeriapsis.diffOsc)}; ignition ${numbers.ignition ? numbers.ignition.delay.toFixed(3) : '?'} s after the modelled start`);
    await fps('Pell periapsis');
    await shot('13-pell-periapsis');
    flightOk = true;
  }
} catch (err) {
  problems.push('flight part stopped: ' + (err && err.stack || err));
  console.log(err);
}

// ============================================================== 9. Lagrange Point scenario, ~5 Pell orbits
try {
  console.log('\n=== 9. Lagrange Point scenario ===');
  const tL = Date.now();
  // back to the title screen through the game's menus: Esc → "Save & return to the Flight Center" → menu → "Main menu"
  if (await E(() => window.__sw.app.currentName === 'flight')) {
    await key('Escape');
    await page.waitForSelector('[data-menu="exit"]', { timeout: 60000 });
    await page.click('[data-menu="exit"]');
    await waitScreen('hub');
  }
  if (await E(() => window.__sw.app.currentName === 'hub')) {
    await page.click('[data-action="menu"]');
    await page.waitForSelector('[data-menu="title"]');
    await page.click('[data-menu="title"]');
  }
  await waitScreen('title');
  await page.click('.sw-menu [data-action="scenarios"]');
  await page.waitForSelector('.sw-scn-modal .sw-scn-grid');
  const btn = page.locator('.sw-scn-card[data-scenario="lagrange-point"] [data-action="start"]');
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  if (await page.$('.sw-modal .sw-btn.danger')) await page.click('.sw-modal .sw-btn.danger');
  await waitScreen('flight');
  await page.waitForSelector('.sw-scn-brief', { timeout: 120000 });
  await shot('14-lagrange-brief');
  await page.click('.sw-scn-brief [data-action="begin"]');
  await page.waitForTimeout(800);
  let s = await st();
  const g = await E(async () => ({ sys: (await import('/js/core/nbody/flight.js')).gravityMode((await import('/js/core/bodies.js')).SYSTEM), id: window.__sw.app.career.scenario && window.__sw.app.career.scenario.id }));
  step('Lagrange Point scenario loaded', g.id === 'lagrange-point' && g.sys === 'nbody' && s.name === 'Tadpole' && s.body === 'verda', 'game control (title → Scenarios → Start → Begin)', `${s.name} about ${s.body}, gravity ${g.sys}`);
  // L4 read-outs: the scenario's own angleFromL4 / l4State (script read)
  await E(async () => {
    const S = await import('/js/core/scenarios.js');
    window.__l4ang = (v, ut) => S.angleFromL4(v, ut) * 180 / Math.PI;
    window.__l4dist = (v, ut) => { if (v.body.id !== S.LAGRANGE_PAIR.primary) return NaN; return S.l4State(S.LAGRANGE_PAIR, ut).pos.distanceTo(v.pos); };
  });
  const l0 = await E(() => { const w = window.__sw.world, v = w.active; return { ang: window.__l4ang(v, w.ut), dist: window.__l4dist(v, w.ut), ut: w.ut }; });
  const P = await E(async () => (await import('/js/core/bodies.js')).SYSTEM.byId.pell.orbit.period);
  console.log(`  start: ${l0.ang.toFixed(3)}° / ${km(l0.dist)} from L4; Pell period ${(P / 86400).toFixed(2)} d`);
  await fps('Lagrange start');
  await shot('15-lagrange-start');
  const samples = [];
  const tW = Date.now();
  await resetTrack();
  for (let k = 1; k <= 5; k++) {
    await ff(P, 'false', { warp: true, track: 'window.__l4ang(v, w.ut)' });
    const r = await E(() => { const w = window.__sw.world, v = w.active; return { ut: w.ut, ang: window.__l4ang(v, w.ut), dist: window.__l4dist(v, w.ut), body: v.body.id, dead: v.dead, warp: w.warpIndex }; });
    r.orbits = (r.ut - l0.ut) / P;
    samples.push(r);
    console.log(`  after ${r.orbits.toFixed(2)} Pell orbits: ${r.ang.toFixed(2)}° / ${km(r.dist)} from L4 (body ${r.body})`);
    if (r.body !== 'verda' || r.dead) break;
  }
  const tr = await getTrack();
  const last = samples[samples.length - 1];
  const objectives = await E(() => [...document.querySelectorAll('.sw-scn-panel .sw-scn-list li')].map(li => (li.className || '') + ': ' + li.textContent));
  numbers.l4 = { start: l0, pellPeriodDays: P / 86400, samples, maxAngleDeg: tr.max, minAngleDeg: tr.min, objectives, wallMin: (Date.now() - tW) / 60000 };
  step('About 5 Pell orbits warped near L4', last && last.orbits > 4.9 && last.body === 'verda', 'script → game (world.setWarp + update loop) + script read (scenarios.angleFromL4)', `start ${l0.ang.toFixed(2)}°, end ${last && last.ang.toFixed(2)}° (${last && km(last.dist)}), max ${tr.max.toFixed(2)}° over ${last && last.orbits.toFixed(2)} orbits; ${((Date.now() - tL) / 60000).toFixed(1)} min wall`);
  step('Tadpole stays within 15° of L4 (the scenario\'s own 5-orbit bound)', Number.isFinite(tr.max) && tr.max < 15, 'script read', `max ${tr.max.toFixed(2)}°; objectives: ${objectives.join(' | ')}`);
  await fps('Lagrange end');
  await setMap(true);
  await E(() => { const m = window.__sw.app.flight.map; m.focus('verda', { instant: true }); m.setView({ dist: 5.2e7, pitch: 1.2, yaw: 0.4 }); });
  await page.waitForTimeout(2000);
  await shot('16-lagrange-map-after-5-orbits');
} catch (err) {
  problems.push('Lagrange part stopped: ' + (err && err.stack || err));
  console.log(err);
}

step('No console errors, page errors or failed requests', consoleErrors.length === 0, 'listener', consoleErrors.length ? consoleErrors.slice(0, 5).join(' | ') : 'none');
await browser.close();
await server.close();

const runtime = (Date.now() - T0) / 60000;
console.log('\n================ SUMMARY ================');
console.log(`browser: ${browserKind} ${browserVersion}; runtime ${runtime.toFixed(1)} min`);
for (const x of steps) console.log(`  ${x.pass ? 'PASS' : 'FAIL'}  ${x.name}  [${x.how}]${x.detail ? '\n          ' + x.detail : ''}`);
console.log('numbers: ' + JSON.stringify(numbers, null, 1));
console.log('fps: ' + fpsLog.map(f => `${f.label} ${f.fps ?? '?'} fps (${f.frameMs ?? '?'} ms)`).join('; '));
console.log('console errors: ' + (consoleErrors.length ? '\n  ' + consoleErrors.join('\n  ') : 'none'));
const relevantWarn = [...new Set(warnings.filter(w => /\[map\]|\[flight\]|nbody|refine|target/i.test(w)))];
if (relevantWarn.length) console.log('game warnings: ' + relevantWarn.slice(0, 10).join(' | '));
console.log('screenshots:\n  ' + shots.join('\n  '));
console.log(`\n${steps.filter(x => x.pass).length}/${steps.length} steps passed, ${problems.length} problems`);
for (const p of problems) console.log('  ' + p);
fs.writeFileSync(path.join(OUT, 'nbflight-summary.json'), JSON.stringify({ browser: browserKind + ' ' + browserVersion, runtimeMin: runtime, steps, numbers, fps: fpsLog, consoleErrors, problems, shots }, null, 1));
process.exit(problems.length ? 1 : 0);
