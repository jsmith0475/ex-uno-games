// The Noah Protocol (unofficial fan game): the optional flying moment on the page. A canvas in the ship's local frame
// (along-track across, radial up), four thrusters held by touch or keys, readouts, and "Hand it to guidance".
// The physics is desk/core/flight.js; this file only draws it and reads the controls. Colours come from the
// theme's custom properties (--k-accent, --k-alert, --k-ok, --k-text, --k-bg) on the dialog's own element.
//
//   flView({ title, altKm, u, onDone(result), onGuidance() }) -> { node, start(), stop(), state(), auto(fast) }
//   onDone gets flResult(...) once the approach ends and the player taps Continue; onGuidance when they hand it over.
// Keys while open: arrows or WASD fire the thrusters (Up/W radial out, Down/S radial in, Right/D prograde,
// Left/A retrograde), G hands it to guidance.
import { el, clear } from '../../../../kit/js/dom.js';
import { flNewApproach, flStep, flPilot, flResult, flRange, flClosing, flPropagate, FL_RULES, FL_REASONS } from '../core/flight.js';

const FL_KEYS = {
  ArrowUp: ['x', 1], w: ['x', 1], W: ['x', 1], ArrowDown: ['x', -1], s: ['x', -1], S: ['x', -1],
  ArrowRight: ['y', 1], d: ['y', 1], D: ['y', 1], ArrowLeft: ['y', -1], a: ['y', -1], A: ['y', -1],
};

export function flView({ title, altKm, u, onDone, onGuidance }) {
  let s = flNewApproach({ altKm, u });
  const held = { x: 0, y: 0 }, keys = new Set();
  let raf = 0, last = 0, autopilot = false, finished = false, view = 0;

  const canvas = el('canvas', { class: 'dk-fl-canvas', attrs: { 'aria-label': 'Approach view: the lift and the ship\'s docking port', role: 'img' } });
  const rd = {};
  const readout = (id, label) => el('div', { class: 'dk-fl-read', data: { read: id } },
    el('span', { class: 'k-label', text: label }), rd[id] = el('span', { class: 'k-value' }));
  const fuelFill = el('span', { class: 'dk-fl-fuel-fill' });
  const reads = el('div', { class: 'dk-fl-reads' }, readout('range', 'Range'), readout('closing', 'Closing'), readout('offset', 'Off axis'),
    el('div', { class: 'dk-fl-read', data: { read: 'fuel' } }, el('span', { class: 'k-label', text: 'Fuel' }), rd.fuel = el('span', { class: 'k-value' }),
      el('span', { class: 'dk-fl-fuel' }, fuelFill)));
  const btn = (axis, dir, label, aria) => el('button', { class: 'k-btn dk-fl-thrust', type: 'button', data: { action: 'thrust', axis, dir },
    attrs: { 'aria-label': aria }, on: {
      pointerdown: e => { e.preventDefault(); held[axis] = dir; e.currentTarget.dataset.on = 'yes'; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } },
      pointerup: e => release(e, axis, dir), pointercancel: e => release(e, axis, dir), lostpointercapture: e => release(e, axis, dir),
      contextmenu: e => e.preventDefault(),
    } }, label);
  function release(e, axis, dir) { if (held[axis] === dir) held[axis] = 0; e.currentTarget.dataset.on = 'no'; }
  const pad = el('div', { class: 'dk-fl-pad' },
    btn('x', 1, 'Radial out ↑', 'Thrust radial out, away from Earth'),
    btn('y', -1, '← Retro', 'Thrust retrograde, away from the ship'),
    btn('y', 1, 'Pro →', 'Thrust prograde, towards the ship'),
    btn('x', -1, 'Radial in ↓', 'Thrust radial in, towards Earth'));
  const status = el('p', { class: 'dk-fl-status', attrs: { role: 'status', 'aria-live': 'polite' } });
  const P = Math.round(2 * Math.PI / s.n / 60);
  const body = el('div', { class: 'dk-dialog-body dk-fl-body' },
    el('p', { class: 'dk-small', text: `Bring the lift in from behind to the port on the ship. Dock under ${FL_RULES.maxClosing} m/s and within ${FL_RULES.maxOffset} m of the axis. Hold a thruster to fire it. The dotted line shows where the lift will drift if you do nothing.` }),
    canvas, reads, status, pad,
    el('p', { class: 'k-dim dk-small dk-fl-note', text: `The relative motion is real: the Clohessy-Wiltshire equations for a circular orbit at ${altKm} km, one orbit every ${P} minutes. The lift's thrust, its ${FL_RULES.fuel} m/s of fuel and the docking tolerances are demo defaults. Time runs ${FL_RULES.warp} times faster.` }));
  const guideBtn = el('button', { class: 'k-btn', type: 'button', data: { action: 'fl-guidance' }, on: { click: () => { stop(); onGuidance(); } } }, 'Hand it to guidance');
  const actions = el('div', { class: 'dk-dialog-actions' }, guideBtn);
  const node = el('div', { class: 'k-panel dk-dialog dk-flight', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': title } },
    el('div', { class: 'k-panel-head' }, el('h2', { text: title })), body, actions);

  function cmd() {
    if (autopilot) return flPilot(s);
    const kx = (keys.has('x+') ? 1 : 0) - (keys.has('x-') ? 1 : 0), ky = (keys.has('y+') ? 1 : 0) - (keys.has('y-') ? 1 : 0);
    return { x: held.x || kx, y: held.y || ky };
  }
  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.type === 'keydown' && (e.key === 'g' || e.key === 'G') && !finished) { e.preventDefault(); stop(); onGuidance(); return; }
    const k = FL_KEYS[e.key]; if (!k) return;
    e.preventDefault();
    const tag = k[0] + (k[1] > 0 ? '+' : '-');
    if (e.type === 'keydown') keys.add(tag); else keys.delete(tag);
  }
  function frame(now) {
    const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
    if (!finished) {
      s = flStep(s, dt * FL_RULES.warp, cmd());
      if (s.done) finish();
    }
    draw(); readouts();
    raf = requestAnimationFrame(frame);
  }
  function finish() {
    if (finished) return;
    finished = true; held.x = held.y = 0; keys.clear();
    const r = flResult(s);
    node.dataset.outcome = r.outcome;
    status.dataset.tone = r.outcome === 'docked' ? 'ok' : 'alert';
    status.textContent = r.outcome === 'docked'
      ? `Docked at ${r.speed.toFixed(2)} m/s, ${r.offset.toFixed(1)} m off the axis, with ${(FL_RULES.fuel - r.fuelUsed).toFixed(1)} m/s of fuel to spare.`
      : `${FL_REASONS[r.reason] || 'The approach failed.'} Guidance takes it round for a second pass.`;
    for (const b of pad.querySelectorAll('button')) b.disabled = true;
    clear(actions).append(el('button', { class: 'k-btn primary', type: 'button', data: { action: 'fl-continue' }, on: { click: () => { stop(); onDone(r); } } }, 'Continue'));
    draw(); readouts();
    const b = actions.querySelector('button'); if (b) b.focus({ preventScroll: true });
  }
  function readouts() {
    const r = flRange(s), c = s.contact ? s.contact.speed : flClosing(s);
    rd.range.textContent = r < 10 ? `${r.toFixed(1)} m` : `${Math.round(r)} m`;
    rd.closing.textContent = `${c.toFixed(2)} m/s`;
    rd.closing.dataset.tone = c > FL_RULES.maxClosing && r < 40 ? 'alert' : c < 0 ? 'warn' : '';
    rd.offset.textContent = `${s.x >= 0 ? '↑' : '↓'} ${Math.abs(s.x) < 10 ? Math.abs(s.x).toFixed(1) : Math.round(Math.abs(s.x))} m`;
    rd.offset.dataset.tone = Math.abs(s.x) > FL_RULES.maxOffset && r < 40 ? 'alert' : '';
    rd.fuel.textContent = `${s.fuel.toFixed(1)} m/s`;
    fuelFill.style.width = (100 * s.fuel / FL_RULES.fuel) + '%';
    fuelFill.dataset.low = s.fuel < 1.5 ? 'yes' : 'no';
    if (!finished) {
      const t = Math.max(0, FL_RULES.timeLimit - s.t) / FL_RULES.warp;
      status.textContent = autopilot ? 'Scripted pilot flying.' : `Approach window: ${Math.ceil(t)} s left.`;
    }
    for (const b of pad.querySelectorAll('button')) {
      const on = (b.dataset.axis === 'x' ? s.thrusting.x : s.thrusting.y) === Number(b.dataset.dir) && !finished;
      b.dataset.firing = on ? 'yes' : 'no';
    }
  }

  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(node), col = k => css.getPropertyValue(k).trim() || '#888';
    const C = { bg: col('--k-bg'), text: col('--k-text'), accent: col('--k-accent'), alert: col('--k-alert'), ok: col('--k-ok') };
    g.fillStyle = C.bg; g.fillRect(0, 0, w, h);
    // Zoom so the lift and the port both fit; ease towards it.
    const want = Math.max(24, 1.25 * Math.max(-s.y, 2.2 * Math.abs(s.x) * (w / h), 0));
    view = view ? view + (want - view) * 0.08 : want;
    const ox = w * 0.82, oy = h * 0.5, k = (w * 0.74) / view;
    const P = (y, x) => [ox + y * k, oy - x * k];
    // Grid: a round step in metres.
    const step = [5, 10, 25, 50, 100, 250][[5, 10, 25, 50, 100, 250].findIndex(v => v * k >= 38)] || 500;
    g.globalAlpha = 0.12; g.strokeStyle = C.text; g.lineWidth = 1; g.beginPath();
    for (let y = 0; ox + y * k > 0; y -= step) { g.moveTo(ox + y * k, 0); g.lineTo(ox + y * k, h); }
    for (let x = 0; oy - x * k > 0; x += step) { g.moveTo(0, oy - x * k); g.lineTo(w, oy - x * k); g.moveTo(0, oy + x * k); g.lineTo(w, oy + x * k); }
    g.stroke(); g.globalAlpha = 1;
    // The approach axis (V-bar) and the tolerance band at the port.
    g.strokeStyle = C.accent; g.setLineDash([6, 6]); g.globalAlpha = 0.6; g.beginPath(); g.moveTo(0, oy); g.lineTo(ox, oy); g.stroke(); g.setLineDash([]);
    g.globalAlpha = 0.18; g.fillStyle = C.ok; const band = Math.max(2, FL_RULES.maxOffset * k);
    g.fillRect(0, oy - band, ox, band * 2); g.globalAlpha = 1;
    // The ship: a hull to the right of the port.
    const hullH = Math.max(18, Math.min(h * 0.5, 30 * k)), hullW = Math.max(12, Math.min(w - ox - 10, 60 * k));
    g.fillStyle = C.text; g.globalAlpha = 0.25; g.fillRect(ox + 4, oy - hullH / 2, hullW, hullH); g.globalAlpha = 1;
    g.strokeStyle = C.text; g.lineWidth = 1.5; g.strokeRect(ox + 4, oy - hullH / 2, hullW, hullH);
    g.fillStyle = C.ok; g.fillRect(ox - 2, oy - 5, 6, 10);
    // Where the lift coasts in the next two minutes (real CW motion, no thrust).
    if (!finished) {
      g.strokeStyle = C.text; g.globalAlpha = 0.55; g.setLineDash([2, 5]); g.beginPath();
      for (let i = 0; i <= 40; i++) { const p = flPropagate(s, s.n, i * 3); const [a, b] = P(p.y, p.x); if (i) g.lineTo(a, b); else g.moveTo(a, b); }
      g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    }
    // The lift, nose to the port, with flames on the thrusters that fire.
    const [lx, ly] = P(s.y, s.x), sz = 9;
    const fire = finished ? { x: 0, y: 0 } : s.thrusting;
    g.fillStyle = C.alert;
    if (fire.y > 0) tri(g, lx - sz - 2, ly, -1, 0);
    if (fire.y < 0) tri(g, lx + sz + 2, ly, 1, 0);
    if (fire.x > 0) tri(g, lx, ly + sz, 0, 1);
    if (fire.x < 0) tri(g, lx, ly - sz, 0, -1);
    g.fillStyle = node.dataset.outcome === 'failed' ? C.alert : C.accent;
    g.beginPath(); g.moveTo(lx + sz, ly); g.lineTo(lx - sz, ly - sz * 0.75); g.lineTo(lx - sz * 0.6, ly); g.lineTo(lx - sz, ly + sz * 0.75); g.closePath(); g.fill();
    // Labels.
    g.fillStyle = C.text; g.globalAlpha = 0.75; g.font = '11px ' + (css.getPropertyValue('--k-font-mono').trim() || 'monospace');
    g.textAlign = 'left'; g.fillText('↑ away from Earth', 8, 14); g.fillText('↓ Earth', 8, h - 8);
    g.textAlign = 'right'; g.fillText('direction of flight →', w - 8, h - 8); g.fillText(`grid ${step} m`, w - 8, 14);
    g.globalAlpha = 1; g.textAlign = 'left';
  }
  function tri(g, x, y, dx, dy) {
    const L = 10, W = 4;
    g.beginPath(); g.moveTo(x + dx * L, y + dy * L); g.lineTo(x - dy * W, y + dx * W); g.lineTo(x + dy * W, y - dx * W); g.closePath(); g.fill();
  }

  function start() {
    document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKey);
    last = 0; raf = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKey);
  }
  return {
    node, start, stop,
    state: () => ({ range: flRange(s), closing: flClosing(s), offset: s.x, fuel: s.fuel, t: s.t, done: s.done, outcome: s.outcome, reason: s.reason, finished }),
    // Test hook: the scripted careful pilot flies it; fast runs it to the end at once.
    auto(fast) {
      autopilot = true;
      if (fast) { for (let g = 0; g < 20000 && !s.done; g++) s = flStep(s, FL_RULES.subStep, flPilot(s)); if (s.done) finish(); }
    },
  };
}
