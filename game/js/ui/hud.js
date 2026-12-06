// The flight display: thin teal lines over the picture. A canvas carries the marks that sit on the world
// (target brackets, the lead mark, the scope); plain page elements carry the words.
import { sub, len, dot, norm, qRot, qRotInv, FWD, dist, scale, add } from '../physics/vec.js';
import { leadPoint } from '../sim/pilot.js';
import { latLonOf } from '../physics/earth.js';
import { elements } from '../physics/orbit.js';
import { tToDate } from '../physics/solar_constants.js';

const TEAL = '#35f5d0', WARM = '#ffc98a', RED = '#ff6a3a', DIM = 'rgba(53,245,208,0.45)';
const $ = (s, r = document) => r.querySelector(s);
const km = m => (m >= 9950 ? (m / 1000).toFixed(m >= 99500 ? 0 : 1) + ' km' : Math.round(m) + ' m');
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

export class Hud {
  constructor(root, canvas) {
    this.root = root; this.cv = canvas; this.g = canvas.getContext('2d');
    this.el = {
      obj: $('#objectives', root), comm: $('#comm', root), commWho: $('#comm-who', root), commText: $('#comm-text', root),
      clock: $('#clock', root), convoy: $('#convoy', root), status: $('#status', root), hint: $('#hint', root), warp: $('#warp', root),
      banner: $('#banner', root), where: $('#where', root),
    };
    this.commUntil = 0; this.commQueue = []; this.bannerUntil = 0; this._objKey = ''; this._slow = 0;
    this.resize();
  }
  resize() {
    const d = Math.min(window.devicePixelRatio || 1, 2), c = this.cv;
    this.w = c.clientWidth; this.h = c.clientHeight; c.width = this.w * d; c.height = this.h * d; this.d = d;
  }
  comm(m) { this.commQueue.push(m); }
  banner(text, secs = 3, kind = '') { const b = this.el.banner; b.textContent = text; b.className = 'show ' + kind; this.bannerUntil = performance.now() + secs * 1000; }

  /** Draw one frame. `st` = { mission, view, mouse: {x, y} (-1..1), now, warp, mapMode } */
  draw(st) {
    const { mission: m, view, now } = st, g = this.g, W = this.w, H = this.h;
    g.setTransform(this.d, 0, 0, this.d, 0, 0);
    g.clearRect(0, 0, W, H);
    const me = m.player, fighter = me.kind === 'interceptor', tgt = m.target();
    g.lineWidth = 1.25; g.font = '11px ui-monospace, Menlo, Consolas, monospace'; g.textBaseline = 'middle';
    // --- every contact gets a small mark; the target gets a full bracket
    const placed = [], map = view.mode === 'map';
    const order = m.world.entities.slice().sort((a, b) => (b === tgt) - (a === tgt));
    for (const e of order) {
      if (!e.alive || e.hidden || e.gone) continue;
      if (e === me) { if (map) { const p = view.project(e.pos); g.fillStyle = '#fff'; g.globalAlpha = 1; g.textAlign = 'left'; g.fillText(e.name.toUpperCase(), p.x + 14, p.y + 14); placed.push(p); } continue; }
      if (map && e.kind !== 'station') continue;
      const p = view.project(e.pos), d = dist(e.pos, me.pos);
      const colr = e.team === 'raider' ? RED : (e.kind === 'lifter' ? TEAL : WARM);
      const isT = e === tgt;
      if (!p.front || p.x < 0 || p.x > W || p.y < 0 || p.y > H) { if (isT) this._edgeArrow(g, p, colr, W, H); continue; }
      const half = Math.max(isT ? 16 : 7, Math.min(140, e.spec.radius / Math.max(d, 1) * H * 0.9));
      g.strokeStyle = colr; g.fillStyle = colr; g.globalAlpha = isT ? 1 : 0.7;
      if (isT) this._bracket(g, p.x, p.y, half + 6, 9);
      else if (e.team === 'raider') { g.beginPath(); g.moveTo(p.x, p.y - half); g.lineTo(p.x + half, p.y); g.lineTo(p.x, p.y + half); g.lineTo(p.x - half, p.y); g.closePath(); g.stroke(); }
      else this._bracket(g, p.x, p.y, half, 4);
      const clash = placed.some(q => Math.abs(q.x - p.x) < 90 && Math.abs(q.y - p.y) < 30);
      if ((isT || d < 30000 || e.kind === 'station' || e.kind === 'carrier') && (isT || !clash)) {
        placed.push(p);
        const rv = sub(e.vel, me.vel), closing = -dot(rv, norm(sub(e.pos, me.pos)));
        g.textAlign = 'left';
        g.fillText(e.name.toUpperCase(), p.x + half + 10, p.y - 7);
        g.globalAlpha *= 0.85;
        g.fillText(km(d) + (isT ? '  ' + (closing >= 0 ? '▸ ' : '◂ ') + Math.abs(closing).toFixed(0) + ' m/s' : ''), p.x + half + 10, p.y + 7);
        if (e.kind === 'lifter' || e.kind === 'raider') { const f = e.hull / e.spec.hull; g.globalAlpha = 0.9; g.strokeRect(p.x - 18, p.y + half + 8, 36, 3); g.fillRect(p.x - 18, p.y + half + 8, 36 * f, 3); }
      }
      g.globalAlpha = 1;
    }
    // --- the interceptor's gunsight
    if (fighter && !st.mapMode) {
      const cx = W / 2, cy = H / 2;
      const nose = view.project(add(me.pos, scale(qRot(me.q, FWD), 2000)));
      g.strokeStyle = TEAL;
      if (nose.front) { g.beginPath(); g.arc(nose.x, nose.y, 14, 0, 6.283); g.moveTo(nose.x - 24, nose.y); g.lineTo(nose.x - 8, nose.y); g.moveTo(nose.x + 8, nose.y); g.lineTo(nose.x + 24, nose.y); g.moveTo(nose.x, nose.y - 24); g.lineTo(nose.x, nose.y - 8); g.stroke(); g.fillStyle = TEAL; g.fillRect(nose.x - 1, nose.y - 1, 2, 2); }
      // where the mouse is steering
      if (!me.ctl.helm) { const mx = cx + st.mouse.x * H * 0.35, my = cy + st.mouse.y * H * 0.35; g.strokeStyle = DIM; g.beginPath(); g.arc(mx, my, 5, 0, 6.283); g.moveTo(cx, cy); g.lineTo(mx, my); g.stroke(); }
      // lead mark: put the sight on it to hit
      if (tgt && tgt.team === 'raider') {
        const d = dist(tgt.pos, me.pos);
        if (d < 4000) {
          const lp = view.project(leadPoint(me, tgt, me.spec.gun.speed));
          if (lp.front) { g.strokeStyle = d < 1600 ? '#fff' : RED; g.beginPath(); g.arc(lp.x, lp.y, 7, 0, 6.283); g.moveTo(lp.x - 11, lp.y); g.lineTo(lp.x + 11, lp.y); g.moveTo(lp.x, lp.y - 11); g.lineTo(lp.x, lp.y + 11); g.stroke(); }
        }
      }
    } else if (!st.mapMode) {
      const nose = view.project(add(me.pos, scale(qRot(me.q, FWD), 20000)));
      if (nose.front) { g.strokeStyle = TEAL; g.beginPath(); g.arc(nose.x, nose.y, 22, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); g.beginPath(); g.arc(nose.x, nose.y, 22, Math.PI * 0.15, Math.PI * 0.85); g.stroke(); g.fillStyle = TEAL; g.fillRect(nose.x - 1, nose.y - 1, 2, 2); }
    }
    // --- velocity mark: which way you are moving against your target
    if (tgt && !st.mapMode) {
      const rv = sub(me.vel, tgt.vel), sp = len(rv);
      if (sp > 2) {
        const p = view.project(add(me.pos, scale(norm(rv), 20000)));
        if (p.front) { g.strokeStyle = WARM; g.beginPath(); g.arc(p.x, p.y, 8, 0, 6.283); g.moveTo(p.x - 14, p.y); g.lineTo(p.x - 8, p.y); g.moveTo(p.x + 8, p.y); g.lineTo(p.x + 14, p.y); g.moveTo(p.x, p.y - 14); g.lineTo(p.x, p.y - 8); g.stroke(); }
      }
    }
    this._scope(g, m, me, tgt, 96, H - 104, 78);
    this._words(st, me, tgt, fighter, now);
  }

  _bracket(g, x, y, s, l) {
    g.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + sx * s, y + sy * (s - l)); g.lineTo(x + sx * s, y + sy * s); g.lineTo(x + sx * (s - l), y + sy * s); }
    g.stroke();
  }
  _edgeArrow(g, p, colr, W, H) {
    let dx = p.x - W / 2, dy = p.y - H / 2;
    if (!p.front) { dx = -dx; dy = -dy; }
    const a = Math.atan2(dy, dx), R = Math.min(W, H) * 0.42, x = W / 2 + Math.cos(a) * R, y = H / 2 + Math.sin(a) * R;
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = colr; g.beginPath(); g.moveTo(12, 0); g.lineTo(-6, -7); g.lineTo(-2, 0); g.lineTo(-6, 7); g.closePath(); g.fill(); g.restore();
  }

  /** The scope: you in the middle, your nose up the page; rings at 1, 10 and 100 km. */
  _scope(g, m, me, tgt, cx, cy, R) {
    g.strokeStyle = DIM; g.fillStyle = 'rgba(2,14,16,0.55)';
    g.beginPath(); g.arc(cx, cy, R, 0, 6.283); g.fill(); g.stroke();
    for (const f of [1 / 3, 2 / 3]) { g.beginPath(); g.arc(cx, cy, R * f, 0, 6.283); g.stroke(); }
    g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
    g.fillStyle = TEAL; g.beginPath(); g.moveTo(cx, cy - 6); g.lineTo(cx + 4, cy + 4); g.lineTo(cx - 4, cy + 4); g.closePath(); g.fill();
    for (const e of m.world.entities) {
      if (!e.alive || e.hidden || e === me || e.gone) continue;
      const b = qRotInv(me.q, sub(e.pos, me.pos)), d = len(b);
      const rr = Math.min(1, Math.max(0, (Math.log10(Math.max(d, 100)) - 2) / 3)) * R;     // 100 m .. 100 km
      const flat = Math.hypot(b[0], b[2]) || 1, x = cx + b[0] / flat * rr, y = cy + b[2] / flat * rr;
      g.fillStyle = g.strokeStyle = e.team === 'raider' ? RED : (e.kind === 'lifter' ? TEAL : WARM);
      const s = e === tgt ? 4 : 3;
      if (b[1] >= 0) g.fillRect(x - s, y - s, s * 2, s * 2); else g.strokeRect(x - s, y - s, s * 2, s * 2);
      if (e === tgt) { g.beginPath(); g.arc(x, y, 8, 0, 6.283); g.stroke(); }
    }
    g.fillStyle = DIM; g.textAlign = 'center'; g.fillText('1', cx + R / 3 + 6, cy + 8); g.fillText('10', cx + R * 2 / 3 + 8, cy + 8); g.fillText('100 km', cx, cy + R + 10);
  }

  _words(st, me, tgt, fighter, now) {
    const m = st.mission, E = this.el, C = m.cfg;
    // objectives (only rewritten when they change)
    const objs = m.objectives(), key = objs.map(o => o.text + o.done + o.active + o.failed).join('|');
    if (key !== this._objKey) {
      this._objKey = key;
      E.obj.innerHTML = objs.map(o => `<li class="${o.done ? (o.failed ? 'failed' : 'done') : o.active ? 'active' : ''}">${o.text}</li>`).join('');
    }
    // crew and radio lines, one at a time
    if (now > this.commUntil && this.commQueue.length) {
      const c = this.commQueue.shift();
      E.commWho.textContent = c.who; E.commText.textContent = c.text; E.comm.className = 'show ' + c.kind;
      this.commUntil = now + Math.min(9000, 2200 + c.text.length * 48) / Math.max(1, Math.min(st.warp, 2));
    } else if (now > this.commUntil) E.comm.className = '';
    if (now > this.bannerUntil) E.banner.className = '';
    if (now - this._slow < 150) return;            // the rest a few times a second is plenty
    this._slow = now;
    E.clock.textContent = tToDate(m.world.t).replace('T', '  ') + '   T+' + mmss(m.time);
    E.warp.textContent = st.warp > 1 ? '▸▸ ×' + st.warp : '';
    // the convoy
    const tau = m.tau;
    let h = '';
    if (m.flags.alarm || m.time > 20) {
      h += `<div class="row head"><span>LIFTERS</span><span>${tau > 0 ? 'dock in ' + mmss(tau) : 'docked'}</span></div>`;
      for (const l of m.lifters) {
        const f = l.hull / l.spec.hull;
        h += `<div class="row ${!l.alive ? 'lost' : f < 0.35 ? 'bad' : ''}"><span>${l.short.toUpperCase()}</span><span class="bar"><i style="width:${(f * 100).toFixed(0)}%"></i></span><span>${l.alive ? (l.docked ? 'aboard' : '800') : 'lost'}</span></div>`;
      }
    }
    E.convoy.innerHTML = h; E.convoy.parentElement.classList.toggle('empty', !h && st.warp <= 1);
    // your craft
    const ll = latLonOf(me.pos, m.world.t), el = elements(me.pos, me.vel);
    let s = `<div class="name">${me.name.toUpperCase()}</div>`;
    if (fighter) {
      const ref = m.refFor(me), sp = len(sub(me.vel, ref.vel));
      s += `<div class="big">${sp.toFixed(0)}<small> m/s vs ${ref.kind === 'lifter' ? 'convoy' : 'ship'}</small></div>`;
      s += `<div class="row"><span>SET</span><span>${me.ctl.assist ? me.ctl.setSpeed.toFixed(0) + ' m/s' : 'free'}</span></div>`;
      s += `<div class="row"><span>HULL</span><span class="bar ${me.hull < 35 ? 'bad' : ''}"><i style="width:${me.hull}%"></i></span></div>`;
      s += `<div class="flags"><b class="${me.ctl.assist ? 'on' : 'warn'}">${me.ctl.assist ? 'ASSIST' : 'DRIFT'}</b><b class="${me.ctl.helm ? 'on' : ''}">HELM</b></div>`;
    } else {
      const nav = me.nav || { range: 0, closing: 0 };
      s += `<div class="big">${(me.ctl.throttle * 100).toFixed(0)}<small> % drive</small></div>`;
      s += `<div class="row"><span>TO HOLD</span><span>${km(nav.range)}</span></div>`;
      s += `<div class="row"><span>CLOSING</span><span>${nav.closing.toFixed(0)} m/s</span></div>`;
      const ord = { manual: 'MANUAL', target: 'AT TARGET', retro: 'RETRO', pro: 'PROGRADE' }[me.ctl.order] || 'MANUAL';
      s += `<div class="flags"><b class="${me.ctl.helm ? 'on' : ''}">HELM</b><b class="${!me.ctl.helm && me.ctl.order !== 'manual' ? 'on' : ''}">${me.ctl.helm ? (m.arrived ? 'HOLDING' : 'FLYING') : ord}</b></div>`;
    }
    s += `<div class="row dim"><span>ALT</span><span>${(ll.alt / 1000).toFixed(0)} km</span></div>`;
    s += `<div class="row dim"><span>ORBIT</span><span>${(el.periAlt / 1000).toFixed(0)} × ${(el.apoAlt / 1000).toFixed(0)} km</span></div>`;
    E.status.innerHTML = s;
    E.where.textContent = `${Math.abs(ll.lat).toFixed(1)}°${ll.lat >= 0 ? 'N' : 'S'}  ${Math.abs(ll.lon).toFixed(1)}°${ll.lon >= 0 ? 'E' : 'W'}`;
    // one line of advice for the step you are on
    E.hint.innerHTML = this._hint(m, me, tgt, fighter);
  }

  _hint(m, me, tgt, fighter) {
    const k = t => `<kbd>${t}</kbd>`;
    if (m.phase === 'done') return '';
    if (m.flags.launching) return 'Launch rail has you';
    if (m.phase === 'landing') return 'Landing rail has you';
    if (!fighter) {
      if (m.canLaunch()) return `${k('L')} launch in an interceptor`;
      if (me.ctl.helm) return m.arrived ? `Holding at the terminal · ${k('.')} run the clock faster · ${k('M')} map` : `Helm is flying · ${k('H')} take it back · ${k('.')} faster`;
      const nav = me.nav || { range: 1e9, closing: 0 }, a = me.spec.mainAcc, stop = nav.closing * nav.closing / (2 * a) + nav.closing * 24;
      if (nav.closing > 15 && stop > nav.range) return `<b class="warn">BRAKE</b> · ${k('2')} turn tail-first, then ${k('W')} burn`;
      if (nav.closing < 15 && nav.range > 3000) return `${k('1')} point at the terminal · ${k('W')} burn · or ${k('H')} let the helm fly`;
      return `${k('1')} face target · ${k('2')} face backwards to brake · ${k('W')}${k('S')} drive · ${k('H')} helm`;
    }
    if (me.ctl.helm) return `Helm is flying · ${k('H')} take it back`;
    if (tgt && tgt.team === 'raider') {
      const d = dist(tgt.pos, me.pos), closing = -dot(sub(tgt.vel, me.vel), norm(sub(tgt.pos, me.pos)));
      if (closing > 80 && closing * closing / 90 > d) return `<b class="warn">BRAKE</b> · ${k('S')} or ${k('X')}`;
      if (d > 4000) return `Point at the raider · ${k('W')} faster · ${k('H')} helm`;
      return `Put the sight on the round mark · ${k('Space')} fire · ${k('T')} next raider`;
    }
    if (m.phase === 'return') return `Fly to the port side of ${m.cfg.ship}, slower than 45 m/s · ${k('H')} helm`;
    return `${k('.')} run the clock faster · ${k('M')} map`;
  }

  /** Names over the map view. */
  mapLabels(st) {
    const { mission: m, view } = st, g = this.g;
    g.font = '11px ui-monospace, Menlo, Consolas, monospace';
    const site = m.cfg.site;
    g.fillStyle = WARM; g.textAlign = 'center';
    g.fillText('ORBITAL MAP · drag to turn · M to close', this.w / 2, 70);
  }
}
