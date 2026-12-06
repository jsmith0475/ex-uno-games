// The Noah Protocol: start-up, screens, keys and the frame loop.
// Address options (for showing and checking the game): ?auto=1 the crew flies everything; ?q=low a lighter picture;
// ?start=flight skip the title and briefing; ?warp=N start with the clock running faster; ?seed=N.
import { View } from './render/view.js';
import { Hud } from './ui/hud.js';
import { Sound } from './ui/audio.js';
import { FirstLift, blankInput } from './sim/first_lift.js';
import { DT } from './sim/world.js';

const Q = new URLSearchParams(location.search);
const opt = { auto: Q.get('auto') === '1', quality: Q.get('q') === 'low' ? 'low' : 'high', start: Q.get('start'), warp: Number(Q.get('warp')) || 1, seed: Number(Q.get('seed')) || 7 };
const BEST_KEY = 'exuno-noah.first-lift.best.v1';
const $ = s => document.querySelector(s);
const gl = $('#gl'), flightEl = $('#flight'), screenEl = $('#screen');

let view, hud;
const sound = new Sound();
let mission = null, state = 'boot', warp = 1, acc = 0, last = 0, mapMode = false;
const keys = new Set(), mouse = { x: 0, y: 0, down: false, drag: null, inside: false };

function fatal(e) {
  screenEl.className = 'screen show';
  screenEl.innerHTML = `<div class="card"><div class="eyebrow">THE NOAH PROTOCOL</div><h2>Could not start</h2><p>This game needs a browser with 3D graphics (WebGL 2) switched on. Try a current Chrome, Edge, Firefox or Safari on a computer.</p><p class="small">${String(e && e.message || e)}</p></div>`;
}

// ------------------------------------------------------------------------------------------ screens
const FAN = 'Unofficial and fan-made, a work in progress. Not an official Ex Uno release and not endorsed by its creators. Ex Uno, its names and its story belong to Jon Hill. The ships, people, places and numbers in this game are placeholders invented for it, not Ex Uno canon.';

function show(kind, html) { screenEl.className = 'screen show ' + kind; screenEl.innerHTML = html; }
function hide() { screenEl.className = 'screen'; screenEl.innerHTML = ''; }

function titleScreen() {
  state = 'title'; flightEl.hidden = true; mapMode = false; view.mode = 'chase';
  mission = new FirstLift({ seed: opt.seed }); view.reset();
  let best = null; try { best = JSON.parse(localStorage.getItem(BEST_KEY) || 'null'); } catch { /* ignore */ }
  show('title', `<div class="card">
    <div class="eyebrow">AN EX UNO UNIVERSE FAN GAME · FIRST MISSION</div>
    <h1>The Noah Protocol</h1>
    <div class="rule"></div>
    <p class="lead">14 March 2095. The ice has reached the Carolinas. You command the carrier ${mission.cfg.ship}, and three lifters with 2,400 people are on their way up.</p>
    ${best ? `<p class="grade">BEST SO FAR · ${best.saved.toLocaleString('en-US')} OF 2,400 ABOARD · ${best.grade.toUpperCase()}</p>` : ''}
    <div class="btns"><button class="go" id="s-begin">BEGIN MISSION</button><button id="s-watch">WATCH IT FLOWN</button><button id="s-keys">HOW TO FLY</button></div>
    <p class="small">${FAN}</p></div>`);
  $('#s-begin').onclick = () => { sound.start(); sound.click(); briefing(); };
  $('#s-watch').onclick = () => { sound.start(); sound.click(); opt.auto = true; begin(); };
  $('#s-keys').onclick = () => { sound.start(); sound.click(); keysScreen(titleScreen); };
}

function briefing() {
  state = 'briefing'; opt.auto = false;
  const C = mission.cfg;
  show('', `<div class="card">
    <div class="eyebrow">ORDERS · ${C.ship.toUpperCase()} · 14 MARCH 2095</div>
    <h2>First Lift</h2>
    <p class="lead">Three GEM lifters, Heron, Ibis and Egret, have left ${C.site.name} with 800 people each. They will reach ${C.station} in eight minutes.</p>
    <p><b>1.</b> Bring ${C.ship} to the terminal, thirty kilometres ahead on your orbit. She is 400 metres of ship with one great drive: point, burn, turn tail-first, and burn again to stop.</p>
    <p><b>2.</b> People who were left behind have been raiding lifts for their seats. If they come, launch in an interceptor and drive them off. A raider that is badly hit will break away; you do not have to destroy anyone.</p>
    <p><b>3.</b> See the lifters on to the docking arms, then land back in your own hangar.</p>
    <p>Your crew can fly any step for you: press <kbd>H</kbd> for helm assist at any time, and again to take the controls back.</p>
    <div class="btns"><button class="go" id="s-go">TAKE THE BRIDGE</button><button id="s-keys">HOW TO FLY</button><button id="s-back">BACK</button></div></div>`);
  $('#s-go').onclick = () => { sound.click(); begin(); };
  $('#s-keys').onclick = () => { sound.click(); keysScreen(briefing); };
  $('#s-back').onclick = () => { sound.click(); titleScreen(); };
}

function keysScreen(back) {
  const prev = state; state = prev === 'flight' ? 'paused' : prev;
  const k = (a, b) => `<div><span>${a}</span><span>${b}</span></div>`;
  show('', `<div class="card">
    <div class="eyebrow">HOW TO FLY</div><h2>Keys</h2>
    <div class="keys">
      <div class="col"><h3>YOUR SHIP (THE CARRIER)</h3>
        ${k('Drive up / down', '<kbd>W</kbd> <kbd>S</kbd>')}${k('Full drive / cut', '<kbd>Z</kbd> <kbd>X</kbd>')}${k('Turn', '<kbd>A</kbd> <kbd>D</kbd> or arrows')}${k('Nose up / down', '<kbd>↓</kbd> <kbd>↑</kbd>')}${k('Roll', '<kbd>Q</kbd> <kbd>E</kbd>')}
        ${k('Face the target', '<kbd>1</kbd>')}${k('Face backwards to brake', '<kbd>2</kbd>')}${k('Face the way you move', '<kbd>3</kbd>')}${k('Look around', 'drag the mouse')}${k('Launch an interceptor', '<kbd>L</kbd>')}</div>
      <div class="col"><h3>THE INTERCEPTOR</h3>
        ${k('Steer', 'move the mouse, or arrows')}${k('Faster / slower', '<kbd>W</kbd> <kbd>S</kbd>')}${k('Stop / full speed', '<kbd>X</kbd> <kbd>Z</kbd>')}${k('Slide sideways', '<kbd>A</kbd> <kbd>D</kbd>')}${k('Slide up / down', '<kbd>R</kbd> <kbd>F</kbd>')}${k('Roll', '<kbd>Q</kbd> <kbd>E</kbd>')}
        ${k('Fire', '<kbd>Space</kbd> or click')}${k('Next raider', '<kbd>T</kbd>')}${k('Next contact', '<kbd>Tab</kbd>')}${k('Flight assist on / off (drift)', '<kbd>V</kbd>')}</div>
      <div class="col"><h3>BOTH</h3>
        ${k('Helm assist: the crew flies', '<kbd>H</kbd>')}${k('Orbital map', '<kbd>M</kbd>')}${k('Clock faster / slower', '<kbd>.</kbd> <kbd>,</kbd>')}</div>
      <div class="col"><h3>&nbsp;</h3>
        ${k('Zoom the camera', 'mouse wheel')}${k('Pause and keys', '<kbd>P</kbd> or <kbd>Esc</kbd>')}${k('Sound on / off', '<kbd>N</kbd>')}</div>
    </div>
    <p class="small">With flight assist on, the interceptor holds the speed you set against the nearest big craft and cancels its own sideways drift. Switch it off and it keeps whatever speed it has, so you can turn and fire in any direction while you coast. Orbits are real: gravity from the Earth, the Moon and the Sun acts on every craft all the time.</p>
    <div class="btns"><button class="go" id="s-ok">${prev === 'flight' ? 'RESUME' : 'BACK'}</button>${prev === 'flight' ? '<button id="s-quit">LEAVE MISSION</button>' : ''}</div></div>`);
  $('#s-ok').onclick = () => { sound.click(); if (prev === 'flight') { hide(); state = 'flight'; last = performance.now(); } else back(); };
  const q = $('#s-quit'); if (q) q.onclick = () => { sound.click(); titleScreen(); };
}

function debrief(r) {
  state = 'debrief'; flightEl.hidden = true;
  let best = null; try { best = JSON.parse(localStorage.getItem(BEST_KEY) || 'null'); } catch { /* ignore */ }
  if (!opt.auto && (!best || r.saved > best.saved || (r.saved === best.saved && r.drivenOff > best.drivenOff))) { try { localStorage.setItem(BEST_KEY, JSON.stringify(r)); } catch { /* ignore */ } }
  const line = r.saved === 2400 ? 'Every lifter is on the arms. Two thousand four hundred people who were on the ice this morning are in orbit tonight.'
    : r.saved > 0 ? `${r.saved.toLocaleString('en-US')} people are aboard the terminal. ${(2400 - r.saved).toLocaleString('en-US')} did not come up.`
      : 'No lifter reached the terminal. Two thousand four hundred people did not come up.';
  show('', `<div class="card">
    <div class="eyebrow">AFTER ACTION · FIRST LIFT${opt.auto ? ' · FLOWN BY THE CREW' : ''}</div>
    <h2>${r.saved > 0 ? 'Safe aboard' : 'Lost'}</h2>
    <p class="grade">${r.grade.toUpperCase()}</p>
    <p class="lead">${line}</p>
    <div class="stats"><div><b>${r.saved.toLocaleString('en-US')}</b><span>PEOPLE ABOARD</span></div><div><b>${r.liftersLost}</b><span>LIFTERS LOST</span></div><div><b>${r.drivenOff} / 2</b><span>RAIDERS DRIVEN OFF</span></div><div><b>${r.fightersLost}</b><span>INTERCEPTORS LOST</span></div></div>
    <p>The raiders said there were four thousand of them on the ice. Nobody has sent a ship for them.</p>
    <div class="btns"><button class="go" id="s-again">FLY IT AGAIN</button><button id="s-title">TITLE</button></div>
    <p class="small">This is the first mission of a longer game, built to prove the look and the feel. ${FAN}</p></div>`);
  $('#s-again').onclick = () => { sound.click(); opt.auto = false; briefing(); mission = new FirstLift({ seed: opt.seed + 1 }); view.reset(); };
  $('#s-title').onclick = () => { sound.click(); opt.auto = false; titleScreen(); };
}

function begin() {
  hide();
  mission = new FirstLift({ seed: opt.seed });
  view.reset(); view.mode = 'chase'; mapMode = false;
  hud.commQueue.length = 0; hud.commUntil = 0;
  flightEl.hidden = false; state = 'flight'; warp = Math.max(1, opt.warp); acc = 0; last = performance.now();
  if (opt.auto) mission.carrier.ctl.helm = mission.carrier.ctl.helmWanted = true;
  hud.banner('First Lift', 4);
  gl.focus();
}

// ------------------------------------------------------------------------------------------ keys and mouse
function setWarp(w) { warp = Math.max(1, Math.min(w, mission.maxWarp())); }
function toggleMap() { mapMode = !mapMode; view.mode = mapMode ? 'map' : 'chase'; }

window.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (['Tab', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
  if (state === 'paused' && (k === 'p' || k === 'Escape')) { const b = $('#s-ok'); if (b) b.click(); return; }
  if (state !== 'flight') return;
  if (!e.repeat) {
    const m = mission;
    if (k === 'h') { const on = m.toggleHelm(); hud.banner(on ? 'Helm assist' : 'You have the controls', 1.6); sound.click(); }
    else if (k === 'l') { if (m.launch()) { hud.banner('Launch', 2); sound.launch(); mapMode = false; view.mode = 'chase'; } }
    else if (k === 'v' && m.playerCraft === 'fighter') { const on = m.toggleAssist(); hud.banner(on ? 'Flight assist on' : 'Drift: assist off', 1.6); sound.click(); }
    else if (k === 't') { m.cycleTarget(true); sound.click(); }
    else if (k === 'Tab') { m.cycleTarget(false); sound.click(); }
    else if (k === '1') m.order('target'); else if (k === '2') m.order('retro'); else if (k === '3') m.order('pro');
    else if (k === 'm') { toggleMap(); sound.click(); }
    else if (k === '.') setWarp(warp * 2); else if (k === ',') setWarp(warp / 2);
    else if (k === 'p' || k === 'Escape') keysScreen();
    else if (k === 'n') { sound.setMuted(!sound.muted); hud.banner(sound.muted ? 'Sound off' : 'Sound on', 1.2); }
  }
  keys.add(k);
});
window.addEventListener('keyup', e => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
window.addEventListener('blur', () => keys.clear());
gl.addEventListener('mousemove', e => {
  const r = gl.getBoundingClientRect(), half = r.height * 0.35;
  mouse.x = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / half));
  mouse.y = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / half));
  mouse.inside = true;
  if (mouse.drag && state === 'flight') {
    const dx = e.clientX - mouse.drag.x, dy = e.clientY - mouse.drag.y; mouse.drag = { x: e.clientX, y: e.clientY };
    if (mapMode) { view.map.yaw += dx * 0.006; view.map.pitch = Math.max(0.1, Math.min(1.45, view.map.pitch + dy * 0.005)); }
    else if (mission.playerCraft === 'carrier') { view.user.yaw -= dx * 0.006; view.user.pitch = Math.max(-1.2, Math.min(1.3, view.user.pitch + dy * 0.005)); }
  }
});
gl.addEventListener('mousedown', e => { mouse.down = true; mouse.drag = { x: e.clientX, y: e.clientY }; gl.focus(); });
window.addEventListener('mouseup', () => { mouse.down = false; mouse.drag = null; });
gl.addEventListener('mouseleave', () => { mouse.inside = false; });
gl.addEventListener('wheel', e => {
  e.preventDefault();
  const f = Math.exp(e.deltaY * 0.0012);
  if (mapMode) view.map.dist = Math.max(1.25, Math.min(8, view.map.dist * f));
  else view.user.zoom = Math.max(0.45, Math.min(5, view.user.zoom * f));
}, { passive: false });
gl.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('resize', () => { if (view) { view.resize(); hud.resize(); } });
$('#b-map').onclick = () => { if (state === 'flight') toggleMap(); gl.focus(); };
$('#b-help').onclick = () => { if (state === 'flight') keysScreen(); };
$('#b-mute').onclick = () => { sound.setMuted(!sound.muted); gl.focus(); };

function readInput() {
  const inp = mission.input, on = k => keys.has(k) ? 1 : 0;
  const fighter = mission.playerCraft === 'fighter';
  inp.thrust = on('w') - on('s');
  inp.roll = on('e') - on('q');
  inp.cut = !!on('x'); inp.full = !!on('z');
  let pitch = on('ArrowDown') - on('ArrowUp'), yaw = on('ArrowRight') - on('ArrowLeft');
  if (fighter) {
    inp.strafeX = on('d') - on('a'); inp.strafeY = on('r') - on('f');
    if (!pitch && !yaw && mouse.inside && !mapMode) {
      const dz = 0.07, f = v => (Math.abs(v) < dz ? 0 : Math.sign(v) * Math.pow((Math.abs(v) - dz) / (1 - dz), 1.4));
      yaw = f(mouse.x); pitch = -f(mouse.y);
    }
    inp.fire = !!on(' ') || (mouse.down && !mapMode);
  } else {
    inp.strafeX = inp.strafeY = 0; inp.fire = false;
    yaw += on('d') - on('a');
  }
  inp.pitch = Math.max(-1, Math.min(1, pitch)); inp.yaw = Math.max(-1, Math.min(1, yaw));
}

// ------------------------------------------------------------------------------------------ the loop
function onEvents(list) {
  view.events(list, mission);
  for (const ev of list) {
    if (ev.type === 'comm') { hud.comm(ev); sound.comm(ev.kind); }
    else if (ev.type === 'shot') { if (ev.kind === 'interceptor' || distTo(ev.id) < 2500) sound.shot(ev.kind === 'interceptor'); }
    else if (ev.type === 'hit') { const mine = ev.id === mission.player.id; if (mine || distTo(ev.id) < 4000) sound.hit(mine); }
    else if (ev.type === 'destroyed') { sound.boom(ev.kind === 'lifter'); if (ev.kind === 'lifter') hud.banner(ev.name + ' lost', 4, 'alert'); }
    else if (ev.type === 'alarm') { sound.alarm(); hud.banner('Contacts', 3, 'alert'); if (warp > mission.maxWarp()) warp = 1; }
    else if (ev.type === 'breakoff') hud.banner('Raider breaking off', 2.5);
    else if (ev.type === 'dock') sound.chime();
    else if (ev.type === 'launch') sound.launch();
    else if (ev.type === 'landed') { sound.chime(); hud.banner('On the deck', 3); }
  }
}
function distTo(id) { const e = mission.world.byId(id), p = mission.player; return e ? Math.hypot(e.pos[0] - p.pos[0], e.pos[1] - p.pos[1], e.pos[2] - p.pos[2]) : 1e9; }

/** "Watch it flown": the crew's helm assist flies every step and launches when the raiders come. */
function crewFlies() {
  mission.player.ctl.helm = true;
  if (mission.canLaunch() && mission.time > mission.cfg.alarm + 6) { mission.launch(); mission.fighter.ctl.helm = true; }
}
/** For checks: run the mission forward `secs` seconds at once (no drawing in between). */
function skip(secs) {
  for (let k = 0, n = Math.round(secs / DT); k < n && mission.phase !== 'done'; k++) { if (opt.auto) crewFlies(); mission.step(DT); }
  const evs = mission.world.events.splice(0); if (evs.length) onEvents(evs.filter(e => e.type === 'comm').slice(-1));
  return mission.time;
}

let doneAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  if (!mission) return;
  if (state === 'flight') {
    readInput();
    if (warp > mission.maxWarp()) warp = mission.maxWarp();
    acc += dt * warp;
    let n = 0;
    while (acc >= DT && n < 48) { if (opt.auto) crewFlies(); mission.step(DT); acc -= DT; n++; }
    if (n === 48) acc = 0;
    const evs = mission.world.events.splice(0);
    if (evs.length) onEvents(evs);
    sound.setDrive(mission.player.throttle, mission.playerCraft === 'fighter');
    if (mission.phase === 'done') { if (!doneAt) doneAt = now + 3500; else if (now > doneAt) { doneAt = 0; debrief(mission.result); } }
  } else if (state === 'title' || state === 'briefing') {
    mission.world.step(Math.min(dt, 0.05));
    mission.world.events.length = 0;
    sound.setDrive(0.0, false);
  }
  view.frame(mission, dt, { title: state === 'title' || state === 'briefing' || state === 'debrief' });
  view.setOrigin(mission.player.pos);
  if (state === 'flight' || state === 'paused') { hud.draw({ mission, view, mouse, now, warp, mapMode }); if (mapMode) hud.mapLabels({ mission, view }); }
  else hud.g.clearRect(0, 0, hud.cv.width, hud.cv.height);
}

try {
  view = new View(gl, { quality: opt.quality });
  hud = new Hud(flightEl, $('#hud'));
  window.__np = { get mission() { return mission; }, get state() { return state; }, get warp() { return warp; }, view, opt, begin, skip, setWarp: w => { warp = w; } };
  if (opt.start === 'flight') { mission = new FirstLift({ seed: opt.seed }); begin(); } else titleScreen();
  last = performance.now();
  requestAnimationFrame(frame);
} catch (e) { console.error(e); fatal(e); }
