// End-to-end test of flying in n-body gravity (docs/NBODY_FLIGHT.md, E3): the New Game gravity choice (and the
// ?gravity=nbody address switch that preselects it), a new game whose flights are in n-body gravity, the map's
// numeric path and its cache, a maneuver node's numeric preview, the "Refine node" button (present and harmless),
// the conic overlay, the osculating labels, the Lagrange Point scenario, no console errors, and a conic game whose
// map still draws conics exactly as before.
//   node tests/e2e/nbody.mjs            screenshots: tests/out/nbody-*.png (OUT=dir to put them elsewhere)
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startServer, loadPlaywright, CHROMIUM_ARGS } from './server.mjs';

const { chromium } = await loadPlaywright();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = process.env.OUT ? path.resolve(process.env.OUT) : path.join(ROOT, 'tests/out');
fs.mkdirSync(OUT, { recursive: true });
const TARGETING = fs.existsSync(path.join(ROOT, 'js/core/nbody/targeting.js'));

const problems = [];
let checks = 0;
function ok(cond, what) { checks++; if (!cond) { problems.push('FAILED: ' + what); console.log('  ✗ ' + what); } else console.log('  ✓ ' + what); return !!cond; }

const server = await startServer(ROOT);
const browser = await chromium.launch({ args: CHROMIUM_ARGS });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.setDefaultTimeout(240000);
let errors = [];
page.on('console', m => {
  if (m.type() !== 'error' || /GL Driver Message|GPU stall/.test(m.text())) return;
  // without the targeting module (written separately) the button says so; its missing file is the one allowed 404
  if (!TARGETING && /404|Failed to load resource|targeting\.js/.test(m.text() + (m.location()?.url || ''))) return;
  errors.push('console error: ' + m.text() + ' @ ' + (m.location()?.url || ''));
});
page.on('pageerror', e => errors.push('page error: ' + (e.stack || e.message)));
const noErrors = what => { const list = errors; errors = []; return ok(list.length === 0, what + ': no console or page errors' + (list.length ? ' → ' + list.slice(0, 3).join(' | ') : '')); };

const E = (fn, arg) => page.evaluate(fn, arg);
const shot = name => page.screenshot({ path: path.join(OUT, `nbody-${name}.png`), timeout: 240000 }).then(() => console.log('  (screenshot ' + path.join(OUT, `nbody-${name}.png`) + ')'), e => console.log('  (screenshot ' + name + ' skipped: ' + e.message.split('\n')[0] + ')'));
async function waitScreen(name) {
  await page.waitForFunction(n => window.__sw && window.__sw.app.currentName === n && window.__sw.app.current, name, { timeout: 900000 });
  await page.waitForTimeout(300);
}
const mapDbg = () => E(() => window.__sw.app.flight && window.__sw.app.flight.map ? window.__sw.app.flight.map.debug() : null);
async function waitMap(test, ms = 60000) {
  let d = await mapDbg();
  for (const t0 = Date.now(); !(d && test(d)) && Date.now() - t0 < ms;) { await page.waitForTimeout(250); d = await mapDbg(); }
  return d;
}
async function openMap() {
  await E(() => { if (!window.__sw.app.flight.mapOpen) window.__sw.app.input && document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', key: 'm', bubbles: true })); });
  await page.waitForFunction(() => window.__sw.app.flight && window.__sw.app.flight.mapOpen, null, { timeout: 60000 }).catch(() => {});
  if (!(await E(() => window.__sw.app.flight.mapOpen))) { await page.keyboard.press('KeyM'); await page.waitForFunction(() => window.__sw.app.flight.mapOpen, null, { timeout: 60000 }); }
  await page.waitForTimeout(800);
}
const gravityNow = () => E(async () => (await import('/js/core/nbody/flight.js')).gravityMode((await import('/js/core/bodies.js')).SYSTEM));

try {
  console.log('\n=== n-body flight: screens and map ===');
  await page.goto(server.url + '?gravity=nbody', { timeout: 240000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1' && window.__sw && window.__sw.app, null, { timeout: 240000 });
  await E(async () => { localStorage.clear(); localStorage.setItem('starwright.whatsnew.v1', (await import('/js/ui/whatsnew.js')).RELEASES[0].id); });
  await page.reload({ timeout: 240000 });
  await page.waitForFunction(() => document.body.dataset.ready === '1' && window.__sw && window.__sw.app && window.__sw.app.currentName === 'title', null, { timeout: 240000 });

  // ------------------------------------------------------------------ 1. New Game: the gravity choice
  console.log('\n--- new game in n-body gravity');
  {
    const wn = await E(async () => (await import('/js/ui/whatsnew.js')).RELEASES[0]);
    ok(wn.id === 'nbody-flight' && wn.date === '2026-12-05' && /N-body/.test(wn.text), "What's New leads with n-body flight: " + wn.title);
    await page.click('.sw-menu [data-action="new"]');
    await page.waitForSelector('[data-role="gravity"] [data-gravity="nbody"]');
    const g = await E(() => ({ on: [...document.querySelectorAll('[data-gravity]')].filter(b => b.classList.contains('on')).map(b => b.dataset.gravity), all: [...document.querySelectorAll('[data-gravity]')].map(b => b.textContent), note: document.querySelector('[data-role="gravity-note"]').textContent }));
    ok(g.all.join('|') === 'Patched conics|N-body', 'the dialog offers Gravity: ' + g.all.join(' / '));
    ok(g.on.join() === 'nbody', '?gravity=nbody preselects N-body (' + g.on.join() + '): "' + g.note + '"');
    await page.click('[data-gravity="conic"]');
    ok(await E(() => document.querySelector('[data-gravity="conic"]').classList.contains('on') && !document.querySelector('[data-gravity="nbody"]').classList.contains('on')), 'clicking Patched conics picks it');
    await page.click('[data-gravity="nbody"]');
    await page.click('.sw-mode[data-mode="sandbox"]');
    await shot('01-new-game');
    await page.click('.sw-modal-buttons [data-value="start"]');
    await waitScreen('hub');
    const c = await E(() => ({ g: window.__sw.app.career.gravity, mode: window.__sw.app.career.mode, saved: JSON.parse(localStorage.getItem('starwright.save.v1') || '{}').gravity }));
    ok(c.g === 'nbody' && c.mode === 'sandbox' && c.saved === 'nbody', `the new sandbox game is in n-body gravity and its save says so (${c.g}, saved ${c.saved})`);
    // its first flight: a fresh world in n-body gravity
    await E(async () => {
      const { SCENARIO_CRAFT } = await import('/js/core/scenarios.js');
      window.__sw.app.launch(SCENARIO_CRAFT.Tadpole(), { crew: [] });
    });
    await waitScreen('flight');
    const f = await E(() => ({ kind: window.__sw.world.trajectory && window.__sw.world.trajectory.kind, saved: (window.__sw.world.toJSON() || {}).gravity }));
    ok(await gravityNow() === 'nbody' && f.kind === 'nbody', `the flight is in n-body gravity (system ${await gravityNow()}, rails ${f.kind}, world save says ${f.saved})`);
    noErrors('new game and first flight');
  }

  // ------------------------------------------------------------------ 2. the Lagrange Point scenario and its map
  console.log('\n--- Lagrange Point scenario');
  await E(() => window.__sw.app.scenarios.start('lagrange-point', { force: true }));
  await waitScreen('flight');
  {
    const s = await E(() => ({ id: window.__sw.app.career.scenario && window.__sw.app.career.scenario.id, g: window.__sw.app.career.gravity, v: window.__sw.world.active && window.__sw.world.active.name, body: window.__sw.world.active && window.__sw.world.active.body.id, kind: window.__sw.world.trajectory.kind }));
    ok(s.id === 'lagrange-point' && s.v === 'Tadpole' && s.body === 'verda', `the scenario loads: ${s.v} about ${s.body}`);
    ok(await E(() => !!document.querySelector('[data-action="begin"]')), 'with its brief');
    await shot('02-scenario-brief');
    ok(await gravityNow() === 'nbody' && s.kind === 'nbody' && s.g === 'nbody', `in n-body gravity (system ${await gravityNow()}, rails ${s.kind}, career ${s.g})`);
    // dismiss the brief if one is up
    await E(() => { const b = document.querySelector('[data-action="begin"]'); if (b) b.click(); });
    await page.waitForTimeout(500);
    const hud = await E(() => [...document.querySelectorAll('[data-hud-osc]')].map(n => n.textContent));
    ok(hud.join('|') === 'Ap (osc.)|Pe (osc.)', 'the HUD labels its apsides osculating: ' + hud.join(', '));
  }
  await openMap();
  let d = await waitMap(x => x.chains[0] && x.chains[0].numeric);
  ok(d && d.gravity === 'nbody', 'the map knows it is n-body (' + (d && d.gravity) + ')');
  ok(d && d.chains[0] && d.chains[0].numeric && d.chains[0].points > 100 && d.chains[0].points <= 4000, `the map draws a numeric path (${d && d.chains[0] && d.chains[0].points} points, ${d && d.chains[0] && ((d.chains[0].t1 - d.chains[0].t0) / 86400).toFixed(2)} days)`);
  ok(await E(() => !!document.querySelector('[data-map="osculating"]')), 'the orbit panel says its elements are osculating');
  ok(await E(() => !document.querySelector('[data-map="conic-overlay"]').classList.contains('sw-hidden')), 'the Conic overlay toggle is offered');
  await shot('03-map-l4-close');
  await E(() => { const m = window.__sw.app.flight.map; m.focus('verda', { instant: true }); m.setView({ dist: 5.2e7, pitch: 1.2, yaw: 0.4 }); });
  await page.waitForTimeout(1500);
  await shot('04-map-l4-system');
  {
    // B2: nothing recomputed while nothing changes
    const n0 = (await mapDbg()).nbody.pathComputes;
    await page.waitForTimeout(3000);
    const n1 = (await mapDbg()).nbody.pathComputes;
    ok(n1 === n0, `the path is cached, not recomputed every frame (${n0} → ${n1} computations in 3 s)`);
    // on rails at high warp the stamp moves every step, but the vessel stays on the cached path
    await E(() => window.__sw.world.setWarp(6));
    await page.waitForTimeout(4000);
    const w1 = await E(() => ({ rails: window.__sw.world.active.onRails, warp: window.__sw.world.warpIndex, ut: window.__sw.world.ut }));
    await page.waitForTimeout(3000);
    const n2 = (await mapDbg()).nbody.pathComputes;
    await E(() => window.__sw.world.setWarp(0));
    ok(n2 - n1 <= 3, `under time warp (index ${w1.warp}, rails ${w1.rails}) the path is recomputed only when its horizon runs out (${n2 - n1} times)`);
  }
  // B4: the conic overlay
  await page.click('[data-map="conic-overlay"]');
  d = await waitMap(x => x.nbody && x.nbody.conicDrawn, 10000);
  ok(d.nbody.conicOverlay && d.nbody.conicDrawn, 'the Conic toggle draws the patched-conic path beside the true one');
  await page.waitForTimeout(800);
  await shot('05-map-conic-overlay');
  await page.click('[data-map="conic-overlay"]');
  ok(!(await mapDbg()).nbody.conicOverlay, 'and takes it away again (default off)');

  // ------------------------------------------------------------------ 3. a maneuver node and Refine node
  console.log('\n--- maneuver node, numeric preview, Refine node');
  await E(() => {
    const w = window.__sw.world, v = w.active, m = window.__sw.app.flight.map;
    v.nodes.push({ t: w.ut + 4 * 3600, dv: { prograde: 40, normal: 0, radial: 0 } });
    m.selectNode(v.nodes[0]);
    m.focus(v, { instant: true });
    w.setTarget(v, 'pell');
  });
  d = await waitMap(x => x.chains[1] && x.chains[1].numeric, 60000);
  ok(d.chains[1] && d.chains[1].numeric && d.nbody.previewComputes >= 1, `the node preview is a numeric path from the node (${d.chains[1] && d.chains[1].points} points)`);
  const panel = await E(() => ({ shown: !document.querySelector('[data-map="node-panel"]').classList.contains('sw-hidden'), refine: !document.querySelector('[data-map="refine-node"]').classList.contains('sw-hidden'), result: document.querySelector('.map-node .map-node-result').textContent }));
  ok(panel.shown && panel.refine, 'the node panel shows a Refine node button');
  ok(/^After burn: /.test(panel.result), 'the panel gives the result of the burn: ' + panel.result);
  const pv = d.nbody.previews && d.nbody.previews[0];
  ok(pv && (pv.flown === true ? pv.burnStart < pv.burnEnd && !/instant burn/.test(panel.result) : pv.flown === false && /preview: instant burn/.test(panel.result)),
    `the preview starts where the burn ends as the autopilot flies it, or says it is an instant burn (${JSON.stringify(pv)}, ${(+d.nbody.previewMs).toFixed(1)} ms)`);
  { // B2: the preview is kept while nothing changes (not recomputed each frame)
    const n0 = d.nbody.previewComputes;
    await page.waitForTimeout(3000);
    const n1 = (await mapDbg()).nbody.previewComputes;
    ok(n1 === n0, `the node preview is cached: ${n0} → ${n1} computations over 3 s`);
  }
  await E(() => window.__sw.app.flight.map.setView({ dist: 6e7, pitch: 1.1 }));
  await page.waitForTimeout(1200);
  await shot('06-map-node-preview');
  const before = await E(() => JSON.stringify(window.__sw.world.active.nodes));
  const tClick = Date.now();
  await page.click('[data-map="refine-node"]');
  const tClicked = Date.now();
  await page.waitForFunction(() => { const n = document.querySelector('[data-map="refine-result"]'); return n && n.textContent.length > 0; }, null, { timeout: 600000 });
  const rf = await E(() => ({ msg: document.querySelector('[data-map="refine-result"]').textContent, st: window.__sw.app.flight.map.debug().nbody.refine, nodes: window.__sw.world.active.nodes.map(n => n.dv) }));
  console.log(`  refine: click ${((tClicked - tClick) / 1000).toFixed(1)} s, then ${((Date.now() - tClicked) / 1000).toFixed(1)} s to the message; the refine itself ${rf.st && rf.st.ms} ms (${rf.st && rf.st.evaluations} propagations, burn ${rf.st && rf.st.burn})`);
  ok(/^(Converged in \d+ iterations?|Did not converge)/.test(rf.msg), 'Refine node reports what happened: "' + rf.msg + '"');
  ok(rf.st && (rf.st.converged ? /^Converged/.test(rf.msg) : /^Did not converge/.test(rf.msg)), 'and never claims a success it did not reach (' + JSON.stringify(rf.st) + ')');
  ok(rf.nodes.length === 1 && Object.values(rf.nodes[0]).every(Number.isFinite), 'the node is still there with a finite burn (before ' + before + ', after ' + JSON.stringify(rf.nodes) + ')');
  ok(TARGETING || /not available/.test(rf.msg), TARGETING ? 'the targeting module is present' : 'without the targeting module the button says so and changes nothing');
  await page.waitForTimeout(800);
  await shot('07-map-refined');
  noErrors('Lagrange Point scenario, map, node, refine');

  // ------------------------------------------------------------------ 4. a conic game: the map is as it was
  console.log('\n--- a conic game');
  await E(() => window.__sw.app.flight.map && window.__sw.app.flight.mapOpen && document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', key: 'm', bubbles: true })));
  await E(() => window.__sw.app.scenarios.start('morning-orbit', { force: true }));
  await waitScreen('flight');
  await E(() => { const b = document.querySelector('[data-action="begin"]'); if (b) b.click(); });
  ok(await gravityNow() === 'conic' && (await E(() => window.__sw.world.trajectory.kind)) !== 'nbody', 'a conic scenario puts the system back in patched conics');
  ok(await E(() => document.querySelectorAll('[data-hud-osc]').length === 0 && [...document.querySelectorAll('.fl-kv.orb .k')].map(n => n.textContent).join() === 'Apoapsis,Periapsis'), 'the HUD says Apoapsis / Periapsis as before');
  await openMap();
  d = await waitMap(x => x.chains[0] && x.chains[0].ap > 0);
  ok(d.gravity === 'conic' && d.chains[0] && !d.chains[0].numeric && d.chains[0].patches.length >= 1, 'the conic map draws a conic (' + JSON.stringify(d.chains[0] && { ap: Math.round(d.chains[0].ap), pe: Math.round(d.chains[0].pe) }) + ')');
  await E(() => { const w = window.__sw.world, v = w.active; v.nodes.push({ t: w.ut + 900, dv: { prograde: 30, normal: 0, radial: 0 } }); window.__sw.app.flight.map.selectNode(v.nodes[0]); });
  d = await waitMap(x => x.chains[1] && x.chains[1].ap > 0, 20000);
  const conicUi = await E(() => ({ refine: document.querySelector('[data-map="refine-node"]').classList.contains('sw-hidden'), overlay: document.querySelector('[data-map="conic-overlay"]').classList.contains('sw-hidden'), osc: !!document.querySelector('[data-map="osculating"]') }));
  ok(d.chains[1] && !d.chains[1].numeric, 'a node preview is a conic');
  ok(conicUi.refine && conicUi.overlay && !conicUi.osc, 'no Refine node, no Conic toggle, no osculating note in a conic game');
  await page.waitForTimeout(800);
  await shot('08-conic-map');
  noErrors('conic game');
} catch (err) {
  problems.push('test crashed: ' + (err && err.stack || err));
  console.log(err);
} finally {
  await browser.close();
  await server.close();
}
console.log(`\n${checks} checks, ${problems.length} problems`);
for (const p of problems) console.log('  ' + p);
process.exit(problems.length ? 1 : 0);
