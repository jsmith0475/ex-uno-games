// The Noah Protocol: the flight page's own layer over the engine. Unofficial fan game; placeholders, not canon.
//
// The address picks the lift:  ?np=dock | rendezvous | lift   (js/core/scenarios.js, NP_SCENARIOS)
//   &auto=1     guidance flies the whole lift while the player watches (the "watch a lift" demo)
//   &touch=1    force the touch controls on (they come on by themselves on a phone or tablet)
//   &lift=N     the campaign's lift number, shown in the header and handed back with the result
//   &seats=N    people aboard (0 for the proving flight), shown in the brief
//   &back=URL   where "Return to Lift Operations" goes (default ../)
//
// What it adds: the Ex Uno look (css/exuno.css), a mission card with the objectives and what to do next, one large
// guidance button for the step at hand (ascent, the chase, docking), on-screen controls for touch screens, and the
// result handed back to the Lift Operations page through localStorage (NP_RESULT_KEY).
// Test hook: app.np = { mission, auto, state(), start(), guide(), finish(outcome) }.
import { NP_SHIP, NP_LIFTER } from '../core/scenarios.js';
import { SYSTEM } from '../core/bodies.js';
import { Vector3 } from '../lib/three.module.min.js';

export const NP_RESULT_KEY = 'exuno-np.flight.result.v1';
const MISSIONS = { dock: 'np-dock', rendezvous: 'np-rendezvous', lift: 'np-lift' };
// The engine's small fictional system, dressed as home for this game (the flight page says it is at reduced scale).
const NAMES = { helion: 'Sun', verda: 'Earth', pell: 'Moon' };

const h = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined) n.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k) n.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
  return n;
};
const km = m => (m >= 9950 ? (m / 1000).toFixed(0) + ' km' : m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m');
const clock = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return (m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min ' + String(s % 60).padStart(2, '0') + ' s'); };

/** Pure: which step of the lift the vessel is in. → 'pad' | 'ascent' | 'coast' | 'orbit' | 'near' | 'close' | 'docked' | 'lost' */
export function npPhase(f) {
  if (!f || f.lost) return 'lost';
  if (f.docked) return 'docked';
  if (f.landed) return 'pad';
  if (!f.inOrbit) return f.apoapsis > f.atmo + 3000 && f.altitude > f.atmo * 0.75 ? 'coast' : 'ascent';
  if (f.distance !== null && f.distance <= 250) return 'close';
  if (f.distance !== null && f.distance <= 2500) return 'near';
  return 'orbit';
}
/** Pure: the one guidance program that fits a phase. → { id, label, note } | null */
export function npGuide(phase) {
  if (phase === 'pad' || phase === 'ascent' || phase === 'coast') return { id: 'ascent', label: 'Guidance: fly the ascent', note: 'Lifts off, leans east and circles at 82 km.' };
  if (phase === 'orbit') return { id: 'rendezvous', label: 'Guidance: fly to the ship', note: 'Plans the burns, jumps the wait and stops about 100 m away.' };
  if (phase === 'near') return { id: 'rendezvous', label: 'Guidance: close in', note: 'Brakes to a stop about 100 m from the ship.' };
  if (phase === 'close') return { id: 'dock', label: 'Guidance: dock', note: 'Lines up the rings and closes on thrusters.' };
  return null;
}
/** Pure: what to do now, by hand, in one or two plain sentences. */
export function npHint(phase, f = {}) {
  switch (phase) {
    case 'pad': return 'Press Launch to light the engines. Climb straight up at first.';
    case 'ascent': return f.altitude < 1500 ? 'Straight up until 1 km.' : f.altitude < 45000 ? 'Lean east a little at a time. Be nearly level by 45 km.' : 'Keep burning east until the high point of your path passes 80 km, then cut the engine.';
    case 'coast': return 'Engine off. Coast to the high point, then burn forward until the low point is above 75 km too.';
    case 'orbit': return 'You are in orbit. The ship is ' + km(f.distance || 0) + ' away. Open the map to plan the meeting, or ask guidance.';
    case 'near': return 'Point against your drift and burn to stop beside the ship. Then creep toward it.';
    case 'close': return 'Thrusters on. Line up the rings and close at under 1 m/s. Closing now: ' + (f.relSpeed || 0).toFixed(1) + ' m/s.';
    case 'docked': return 'Docked. The hatches are open.';
    default: return 'The lifter is lost.';
  }
}

/** Pure: the docking aid's reading from the ring-to-ring offset in the lifter's own frame (x right, y ahead, z up, metres). */
export function npAid(off, relSpeed = 0, gas = 1) {
  const lat = Math.hypot(off.x, off.z), span = Math.max(4, Math.min(40, Math.ceil(Math.max(lat, 1) / 4) * 4 * 1.5));
  const dir = lat < 0.6 ? '' : Math.abs(off.x) > Math.abs(off.z) ? (off.x > 0 ? 'right' : 'left') : (off.z > 0 ? 'up' : 'down');
  let say;
  if (gas <= 0.005) say = 'The thruster gas is gone. You cannot steer the last metres: abort the lift.';
  else if (gas < 0.2) say = 'Thruster gas is low. Short taps only, or let guidance finish it.';
  else if (off.y < -1) say = 'The ring is behind you. Turn the nose toward the ship.';
  else if (lat > Math.max(0.6, off.y * 0.04)) say = 'The ring is ' + ({ left: 'to your left', right: 'to your right', up: 'above you', down: 'below you' })[dir] + '. Slide ' + dir + ' until the dot sits in the centre, then stop the slide.';
  else if (relSpeed > 1.2 && off.y < 40) say = 'Too fast. Tap Back until you are under 1 m/s.';
  else if (relSpeed < 0.12) say = 'Lined up. Push forward for a second, then let it coast.';
  else say = 'Lined up and closing. Hands off: let it coast in.';
  return { x: Math.max(-1, Math.min(1, off.x / span)), z: Math.max(-1, Math.min(1, off.z / span)), span, lat, dir, say };
}

const TOUCH_KEYS = {
  up: ['KeyS', 's'], down: ['KeyW', 'w'], left: ['KeyA', 'a'], right: ['KeyD', 'd'], rollL: ['KeyQ', 'q'], rollR: ['KeyE', 'e'],
  fwd: ['KeyH', 'h'], back: ['KeyN', 'n'], tUp: ['KeyI', 'i'], tDown: ['KeyK', 'k'], tLeft: ['KeyJ', 'j'], tRight: ['KeyL', 'l'],
  full: ['KeyZ', 'z'], cut: ['KeyX', 'x'], more: ['ShiftLeft', 'Shift'], less: ['ControlLeft', 'Control'],
  stage: ['Space', ' '], rcs: ['KeyR', 'r'], sas: ['KeyT', 't'], map: ['KeyM', 'm'], slower: ['Comma', ','], faster: ['Period', '.'], cam: ['KeyV', 'v'],
};
function key(type, name) {
  const k = TOUCH_KEYS[name]; if (!k) return;
  window.dispatchEvent(new KeyboardEvent(type, { code: k[0], key: k[1], bubbles: true, cancelable: true, shiftKey: name === 'more', ctrlKey: name === 'less' }));
}

export function installNp(app, { search = location.search } = {}) {
  const q = new URLSearchParams(search);
  const mission = q.get('np');
  if (!mission || !MISSIONS[mission]) return null;
  const auto = q.get('auto') === '1';
  const lift = Math.max(0, parseInt(q.get('lift') || '0', 10) || 0);
  const seats = Math.max(0, Math.min(99, parseInt(q.get('seats') || '0', 10) || 0));
  const back = /^[./\w?=&%-]+$/.test(q.get('back') || '') ? q.get('back') : '../';
  let coarse = false;
  try { coarse = matchMedia('(pointer: coarse)').matches; } catch { /* old browser */ }
  const touch = q.get('touch') === '1' || (q.get('touch') !== '0' && (coarse || Math.min(innerWidth, innerHeight) < 600));

  for (const [id, name] of Object.entries(NAMES)) { const b = SYSTEM.byId[id]; if (b) b.name = name; }
  document.title = 'The Noah Protocol: lift flight';
  document.body.classList.add('np');
  if (touch) document.body.classList.add('np-touch');
  if (auto) document.body.classList.add('np-auto');
  if (!document.querySelector('link[data-np]')) document.head.appendChild(h('link', { rel: 'stylesheet', href: 'css/exuno.css', 'data-np': '1' }));

  // a phone starts on lighter graphics unless the player has chosen otherwise (the engine's governor still adapts)
  try { if (touch && !localStorage.getItem('exuno-np.settings.v1')) { app.settings.gfxQuality = 'medium'; app.settings.gfxVegetation = 'low'; app.applySettings(); } } catch { /* keep defaults */ }
  const P1 = new Vector3(), P2 = new Vector3(), N1 = new Vector3();
  const used = { ascent: false, rendezvous: false, dock: false };
  let lastFlying = null;
  let root = null, started = false, briefOpen = false, ended = null, t0 = 0, manual = !auto, lastPhase = '', autoWait = 0, padsOpen = false;
  const n = {};

  const flight = () => (app.currentName === 'flight' ? app.flight : null);
  const facts = () => {
    const f = flight(), w = f && f.world;
    if (!w) return null;
    const v = w.vessels.find(x => !x.dead && x.type === 'ship' && x.crew && x.crew.length) || null;
    const docked = !!v && (v.dockedPairs || []).length > 0;
    if (!v) return { lost: true };
    const atmo = v.body.atmo ? v.body.atmo.height : 0;
    const ship = docked ? null : w.vessels.find(x => x.name === NP_SHIP && !x.dead) || null;
    // the fleet ship is always the lifter's target (the player never has to find it on the map)
    if (ship && ship.body === v.body && w.getTarget(v) !== ship) { try { w.setTarget(v, ship); } catch { /* not yet */ } }
    const ti = v.targetInfo && v.targetInfo.name === NP_SHIP ? v.targetInfo : null;
    let inOrbit = false;
    try { inOrbit = !v.landed && v.periapsis > atmo && v.altitude > atmo; } catch { inOrbit = false; }
    const fuel = v.resources.fuel || v.resources.ch4 || null, mono = v.resources.mono || null;
    let off = null;
    if (ship && ti && ti.distance < 300 && v.dockPorts[0] && ship.dockPorts[0]) {
      try {
        v.portWorld(v.dockPorts[0], P1, N1); ship.portWorld(ship.dockPorts[0], P2);
        P2.sub(P1).applyQuaternion(v.q.clone().invert());
        off = { x: P2.x, y: P2.y, z: P2.z };
      } catch { off = null; }
    }
    return {
      lost: false, docked, landed: !!v.landed || v.situation === 'prelaunch', inOrbit, atmo,
      altitude: v.altitude, apoapsis: v.apoapsis, periapsis: v.periapsis, speed: inOrbit || !v.surfaceVel ? v.vel.length() : v.surfaceVel.length(),
      distance: ti ? ti.distance : ship && ship.body === v.body ? v.pos.distanceTo(ship.pos) : null, relSpeed: ti ? ti.relSpeed : 0,
      throttle: v.ctrl.throttle, rcs: !!v.ctrl.rcs, sas: !!v.ctrl.sas, dv: v.deltaV || 0,
      fuel: fuel && fuel.max ? fuel.amount / fuel.max : 0, mono: mono && mono.max ? mono.amount / mono.max : 0,
      warp: w.warpIndex || 0, ut: w.ut, assist: f.assistKind || '', vessel: v, off, world: w,
    };
  };

  function runGuide() {
    const f = flight(), fc = facts(); if (!f || !fc || ended) return false;
    if (f.assistKind) { if (f.assistKind === 'dock') f.actions.toggleDockAssist(); else if (f.assistKind === 'ascent') f.actions.toggleAssist(); else f.actions.runProgram(f.assistKind); return true; }
    const g = npGuide(npPhase(fc)); if (!g) return false;
    if (g.id === 'ascent') { f.actions.toggleAssist(); if (f.assistKind === 'ascent') used.ascent = true; }
    else if (g.id === 'rendezvous') {
      if (!f.world.getTarget(fc.vessel)) { const t = f.world.vessels.find(x => x.name === NP_SHIP && !x.dead); if (t) f.world.setTarget(fc.vessel, t); }
      if (f.actions.runProgram('rendezvous')) used.rendezvous = true;
    } else if (g.id === 'dock') { if (!fc.rcs) fc.vessel.ctrl.rcs = true; if (f.actions.toggleDockAssist()) used.dock = true; }
    return !!f.assistKind;
  }

  function finish(outcome) {
    if (ended) return;
    const fc = (outcome === 'docked' && lastFlying) || facts() || {};
    ended = {
      mission, lift, seats, outcome, auto, used: { ...used },
      fuel: +(fc.fuel || 0).toFixed(3), mono: +(fc.mono || 0).toFixed(3), flightSeconds: Math.round((fc.ut || t0) - t0), at: Date.now(),
    };
    try { localStorage.setItem(NP_RESULT_KEY, JSON.stringify(ended)); } catch { /* private mode: the hub will not see it */ }
    drawEnd();
  }
  function leave() { try { app.input.guardUnload(false); } catch { /* not guarding */ } location.href = back; }

  // ------------------------------------------------------------------ drawing
  function build() {
    root = h('div', { class: 'np-root', 'data-np-mission': mission });
    n.bar = h('div', { class: 'np-bar' },
      h('span', { class: 'np-tag', text: 'NOAH PROTOCOL // ' + (auto ? 'WATCH A LIFT' : lift ? 'LIFT ' + String(lift).padStart(2, '0') : 'LIFT') }),
      n.title = h('b', { class: 'np-title' }),
      n.abort = h('button', { class: 'np-btn np-quiet', type: 'button', 'data-np': 'abort', text: auto ? 'Leave' : 'Abort', onclick: () => confirmAbort() }));
    n.card = h('div', { class: 'np-card' },
      n.objs = h('ul', { class: 'np-objs' }),
      n.hint = h('p', { class: 'np-hint', 'data-np': 'hint' }),
      n.read = h('div', { class: 'np-read' }),
      n.aid = h('div', { class: 'np-aid', 'data-np': 'aid', hidden: '' }, h('div', { class: 'np-aid-box' }, n.dot = h('i', { class: 'np-aid-dot' })), n.aidText = h('span', { class: 'np-aid-text' })));
    n.guide = h('div', { class: 'np-guide' },
      n.go = h('button', { class: 'np-btn np-primary', type: 'button', 'data-np': 'guide', onclick: () => { manual = true; runGuide(); draw(); } }),
      n.note = h('small', { class: 'np-note' }));
    const hold = (name, label, cls = '') => {
      const b = h('button', { class: 'np-key ' + cls, type: 'button', 'data-np-key': name, 'aria-label': label, text: label });
      const down = e => { e.preventDefault(); b.classList.add('on'); key('keydown', name); };
      const up = e => { e.preventDefault(); if (!b.classList.contains('on')) return; b.classList.remove('on'); key('keyup', name); };
      b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
      b.addEventListener('contextmenu', e => e.preventDefault());
      return b;
    };
    n.pads = h('div', { class: 'np-pads' },
      h('div', { class: 'np-pad np-turn' }, h('i', { text: 'Turn' }),
        hold('up', '▲', 'u'), hold('left', '◀', 'l'), hold('right', '▶', 'r'), hold('down', '▼', 'd'), hold('rollL', '⟲', 'q'), hold('rollR', '⟳', 'e')),
      h('div', { class: 'np-pad np-move' }, h('i', { text: 'Thrusters' }),
        hold('tUp', '▲', 'u'), hold('tLeft', '◀', 'l'), hold('tRight', '▶', 'r'), hold('tDown', '▼', 'd'), hold('fwd', 'Fwd', 'q'), hold('back', 'Back', 'e')));
    n.strip = h('div', { class: 'np-strip' },
      n.launch = hold('stage', 'Launch', 'np-stage'),
      hold('full', 'Full'), hold('more', '+'), hold('less', '−'), hold('cut', 'Cut'),
      n.padsBtn = h('button', { class: 'np-key', type: 'button', 'data-np': 'pads', text: 'Steer', onclick: () => { padsOpen = !padsOpen; draw(); } }),
      n.rcs = hold('rcs', 'RCS'), n.sas = hold('sas', 'SAS'), hold('map', 'Map'), hold('cam', 'View'), hold('slower', '«'), n.warp = h('span', { class: 'np-warp', text: '1×' }), hold('faster', '»'));
    n.foot = h('div', { class: 'np-foot', text: 'Unofficial fan game. Flown at reduced scale: this Earth is about one tenth the real size, so a lift takes minutes.' });
    n.col = h('div', { class: 'np-col' }, n.card, n.guide);
    root.append(n.bar, n.col, n.pads, n.strip, n.foot);
    document.body.appendChild(root);
  }

  function drawBrief(st) {
    briefOpen = true;
    const box = h('div', { class: 'np-modal', 'data-np': 'brief', role: 'dialog', 'aria-label': 'Lift brief' },
      h('div', { class: 'np-sheet' },
        h('span', { class: 'np-tag', text: auto ? 'WATCH A LIFT' : lift ? 'LIFT ' + String(lift).padStart(2, '0') + ' // FLIGHT BRIEF' : 'FLIGHT BRIEF' }),
        h('h2', { text: st.name }),
        h('p', { class: 'np-where', text: st.situation + (seats ? ' · ' + seats + ' people aboard' : mission === 'dock' && !auto ? ' · proving flight, no passengers' : '') }),
        h('p', { text: auto ? 'Guidance flies this one from the pad to the docking ring. Watch how a lift goes, then fly your own.' : st.brief }),
        h('ul', { class: 'np-objs' }, st.objectives.map(o => h('li', { text: o.text }))),
        auto ? null : h('ol', { class: 'np-tips' }, st.tips.map(t => h('li', { text: t }))),
        auto ? null : h('p', { class: 'np-small', text: touch ? 'The large button at the bottom asks guidance to fly the step you are on. Steer opens the hand controls.' : 'The Guidance button flies the step you are on. Flying a step by hand earns extra seats on later lifts.' }),
        h('div', { class: 'np-row' },
          h('button', { class: 'np-btn np-primary', type: 'button', 'data-np': 'begin', text: auto ? 'Watch' : 'Begin', onclick: () => { box.remove(); briefOpen = false; const fc = facts(); t0 = fc ? fc.ut : 0; draw(); } }))));
    root.appendChild(box);
    try { box.querySelector('[data-np="begin"]').focus({ preventScroll: true }); } catch { /* ignore */ }
  }
  function confirmAbort() {
    if (ended) return leave();
    if (root.querySelector('[data-np="abort-box"]')) return;
    const box = h('div', { class: 'np-modal', 'data-np': 'abort-box', role: 'dialog', 'aria-label': 'Abort the lift' },
      h('div', { class: 'np-sheet' },
        h('h2', { text: auto ? 'Leave the demo?' : 'Abort this lift?' }),
        h('p', { text: auto ? 'Nothing is recorded for a watched lift.' : seats ? 'The lifter returns without docking. The ' + seats + ' people aboard go back on the list and the window is lost.' : 'The proving flight is called off. Nothing is lost.' }),
        h('div', { class: 'np-row' },
          h('button', { class: 'np-btn', type: 'button', 'data-np': 'abort-no', text: 'Keep flying', onclick: () => box.remove() }),
          h('button', { class: 'np-btn np-alert', type: 'button', 'data-np': 'abort-yes', text: auto ? 'Leave' : 'Abort the lift', onclick: () => { box.remove(); if (auto) leave(); else { finish('aborted'); leave(); } } }))));
    root.appendChild(box);
  }
  function drawEnd() {
    const e = ended, ok = e.outcome === 'docked';
    const hand = ['ascent', 'rendezvous', 'dock'].filter(k => !e.used[k] && (k === 'dock' || mission === 'lift' || (k === 'rendezvous' && mission === 'rendezvous')));
    const box = h('div', { class: 'np-modal np-end ' + (ok ? 'ok' : 'bad'), 'data-np': 'end', 'data-outcome': e.outcome, role: 'dialog', 'aria-label': 'Lift result' },
      h('div', { class: 'np-sheet' },
        h('span', { class: 'np-tag', text: ok ? 'DOCKED' : 'LIFT LOST' }),
        h('h2', { text: ok ? (auto ? 'That is a lift.' : seats ? seats + ' people are aboard ' + NP_SHIP + '.' : 'Docked with ' + NP_SHIP + '.') : (seats ? 'The lifter and the ' + seats + ' people aboard are lost.' : 'The lifter is lost.') }),
        ok ? h('p', { text: 'Flight time ' + clock(e.flightSeconds) + '. Propellant left ' + Math.round(e.fuel * 100) + ' %, thruster gas ' + Math.round(e.mono * 100) + ' %.' }) : h('p', { text: 'The window is gone. The fleet does not wait.' }),
        ok && !auto ? h('p', { class: 'np-small', text: hand.length ? 'Flown by hand: ' + hand.map(k => ({ ascent: 'the ascent', rendezvous: 'the chase', dock: 'the docking' })[k]).join(', ') + '.' : 'Guidance flew every step. Fly a step by hand next time for extra seats.' }) : null,
        h('div', { class: 'np-row' },
          h('button', { class: 'np-btn np-primary', type: 'button', 'data-np': 'return', text: auto ? 'To Lift Operations' : 'Return to Lift Operations', onclick: leave }))));
    root.appendChild(box);
  }

  function draw() {
    if (!root) return;
    const st = app.scenarios && app.scenarios.status(), fc = facts();
    if (!st || !fc) return;
    const phase = npPhase(fc);
    root.dataset.phase = phase; root.dataset.assist = fc.assist || '';
    n.title.textContent = st.name;
    const key2 = st.objectives.map(o => (o.done ? 1 : 0)).join('');
    if (n.objs.dataset.key !== key2) {
      n.objs.dataset.key = key2; n.objs.textContent = '';
      const next = st.objectives.findIndex(o => !o.done);
      st.objectives.forEach((o, i) => n.objs.appendChild(h('li', { class: o.done ? 'done' : i === next ? 'next' : '', 'data-objective': o.id, 'data-done': o.done ? '1' : '0', text: o.text })));
    }
    const aid = phase === 'close' && fc.off && !ended ? npAid(fc.off, fc.relSpeed, fc.mono) : null;
    n.aid.hidden = !aid;
    if (aid) {
      n.dot.style.left = (50 + aid.x * 50) + '%'; n.dot.style.top = (50 - aid.z * 50) + '%';
      const t = 'Ring ' + aid.lat.toFixed(1) + ' m off centre, ' + Math.max(0, fc.off.y).toFixed(0) + ' m ahead.';
      if (n.aidText.textContent !== t) n.aidText.textContent = t;
    }
    const hint = fc.assist ? ({ ascent: 'Guidance is flying the ascent.', rendezvous: 'Guidance is flying to the ship. It jumps the long waits.', dock: 'Guidance is docking.', node: 'Guidance is flying the burn.' })[fc.assist] || 'Guidance is flying.' : aid ? aid.say : npHint(phase, fc);
    if (n.hint.textContent !== hint) n.hint.textContent = hint;
    const cells = [['ALT', km(Math.max(0, fc.altitude || 0))], ['SPEED', Math.round(fc.speed || 0) + ' m/s'],
      fc.distance !== null ? ['SHIP', km(fc.distance)] : ['HIGH', km(Math.max(0, fc.apoapsis || 0))],
      fc.distance !== null && fc.distance < 20000 ? ['CLOSING', (fc.relSpeed || 0).toFixed(1) + ' m/s'] : ['LOW', fc.periapsis > 0 ? km(fc.periapsis) : 'none'],
      phase === 'close' || phase === 'near' ? ['GAS', Math.round(fc.mono * 100) + ' %'] : ['FUEL', Math.round(fc.fuel * 100) + ' %']];
    if (n.read.childElementCount !== cells.length) { n.read.textContent = ''; for (const c of cells) n.read.appendChild(h('span', {}, h('i', {}), h('b', {}))); }
    cells.forEach((c, i) => { const s = n.read.children[i]; if (s.firstChild.textContent !== c[0]) s.firstChild.textContent = c[0]; if (s.lastChild.textContent !== c[1]) s.lastChild.textContent = c[1]; });
    const g = npGuide(phase);
    const label = fc.assist ? 'Take over by hand' : g ? g.label : '';
    n.guide.hidden = !g || auto || !!ended || briefOpen;
    if (n.go.textContent !== label) n.go.textContent = label;
    n.go.classList.toggle('on', !!fc.assist);
    const note = fc.assist ? 'Guidance has the controls.' : g ? g.note : '';
    if (n.note.textContent !== note) n.note.textContent = note;
    const lbl = phase === 'pad' ? 'Launch' : 'Stage';
    if (n.launch.textContent !== lbl) n.launch.textContent = lbl;
    n.rcs.classList.toggle('lit', fc.rcs); n.sas.classList.toggle('lit', fc.sas);
    const wr = fc.warp ? '»' + fc.warp : '1×';
    if (n.warp.textContent !== wr) n.warp.textContent = wr;
    n.pads.hidden = !padsOpen || auto || !!ended || briefOpen;
    n.padsBtn.classList.toggle('lit', padsOpen);
    document.body.classList.toggle('np-pads-open', !n.pads.hidden);
    n.strip.hidden = auto || !!ended || briefOpen;
    if (!touch) { const tl = document.querySelector('.fl-tl'); const r = tl && tl.getBoundingClientRect(); const top = r && r.height > 0 ? Math.round(r.bottom + 6) + 'px' : ''; if (n.col.style.top !== top) n.col.style.top = top; }
  }

  function tick() {
    if (!started) return;
    const f = flight();
    if (!f) return;
    if (!root) build();
    const st = app.scenarios && app.scenarios.status();
    if (!st) return;
    // the engine's own brief steps aside for ours
    const panel = app.scenarios.panel;
    if (panel && panel.brief) { panel.closeBrief(); drawBrief(st); }
    const fc = facts();
    if (!fc) return;
    if (!fc.lost && !fc.docked) lastFlying = { fuel: fc.fuel, mono: fc.mono, ut: fc.ut };
    if (!ended && !briefOpen) {
      if (st.complete || fc.docked) finish('docked');
      else if (fc.lost) finish('lost');
      else if (auto && !fc.assist) {
        // watch mode: guidance takes each step in turn, a moment after the last one ends
        if (++autoWait >= 4) { autoWait = 0; runGuide(); }
      } else autoWait = 0;
      if (fc.assist && used[fc.assist] === false) used[fc.assist] = true;
      // a watched lift runs the slow parts a little faster than life
      if (auto && fc.warp === 0 && (fc.assist === 'ascent' || fc.assist === 'dock') && !fc.landed) { try { fc.world.setWarp(fc.assist === 'ascent' ? 2 : 1); } catch { /* keep real time */ } }
    }
    const phase = npPhase(fc);
    if (phase !== lastPhase) { lastPhase = phase; if (phase === 'close' && touch && manual && !padsOpen) padsOpen = true; }
    draw();
  }

  async function start() {
    if (started) return true;
    const mod = await import('../ui/scenarios.js');
    const ok = await mod.startScenario(app, MISSIONS[mission], { force: true });
    started = ok;
    return ok;
  }

  // two fingers on the picture zoom the camera (the engine reads the wheel; one finger already turns the view)
  (function pinch() {
    const canvas = document.getElementById('gl'); if (!canvas) return;
    const pts = new Map(); let last = 0;
    const span = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) last = span(); } });
    canvas.addEventListener('pointermove', e => {
      if (e.pointerType !== 'touch' || !pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size !== 2) return;
      const d = span(), step = d - last;
      if (Math.abs(step) < 4) return;
      last = d;
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -step * 2.5, deltaMode: 0, bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }));
    });
    const drop = e => { pts.delete(e.pointerId); };
    canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
  })();

  setInterval(() => { try { tick(); } catch (err) { console.error('[np] tick:', err); } }, 250);
  app.np = {
    mission, auto, touch, lift, seats, start, finish, guide: runGuide,
    state: () => { const fc = facts(); return { started, briefOpen, ended, used: { ...used }, phase: fc ? npPhase(fc) : '', facts: fc ? { ...fc, vessel: undefined, world: undefined } : null }; },
  };
  void NP_LIFTER; void manual;
  return app.np;
}
