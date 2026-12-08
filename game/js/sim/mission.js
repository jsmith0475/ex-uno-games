// The mission engine: one set of rules that every story mission runs on. A scenario (js/story/*.js) says where and
// when it happens, who is there, what is said, and the steps the captain has to carry out; this file flies the
// ships, runs the crew's helm, the raiders, launching and landing, towing, scanning and docking. Rules only; no
// drawing, so a whole mission can be played in a test without a screen.
import { add, sub, scale, addScaled, len, norm, dot, cross, clamp, dist, qRot, qLook, rotateAbout, anyPerp, FWD, deg } from '../physics/vec.js';
import { R_EARTH, R_MOON, GM_EARTH, GM_MOON, siteDir, poleDir, latLonOf } from '../physics/earth.js';
import { elements } from '../physics/orbit.js';
import { World, makeEntity, orbitFrame, DT } from './world.js';
import { SPECS } from './specs.js';
import { turnToward, ratesToFace, noseError, stickRates, closingVelocity, smallCraftDrive, smallCraftManual, leadPoint, tryFire, helmGoTo, capitalManual } from './pilot.js';

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const nearest = (me, list) => list.reduce((b, e) => (!b || dist(e.pos, me.pos) < dist(b.pos, me.pos) ? e : b), null);
const fmtKm = d => d >= 10000 ? (d / 1000).toFixed(0) + ' km' : d >= 1000 ? (d / 1000).toFixed(1) + ' km' : d.toFixed(0) + ' m';
export const blankInput = () => ({ pitch: 0, yaw: 0, roll: 0, thrust: 0, strafeX: 0, strafeY: 0, fire: false, cut: false, full: false, boost: false, fireMissile: false, flare: false });

/** The largest rubble (debris `size`) the point-defence guns can break up; bigger chunks must be flown around. */
const PDC_MAX_SIZE = 1.5;
/** Will `h` pass within `reach` metres of `d` in the next `horizon` seconds, moving as they are now? */
function onCollisionCourse(h, d, reach, horizon = 30) {
  const r = sub(h.pos, d.pos), v = sub(h.vel, d.vel), vv = dot(v, v);
  const t = vv > 1e-9 ? clamp(-dot(r, v) / vv, 0, horizon) : 0;
  return len(addScaled(r, v, t)) < reach;
}

export class Mission {
  /**
   * @param {object} sc scenario
   * @param {{seed?:number, story?:object}} o story = what the campaign remembers (choices made, people saved, ship name)
   */
  constructor(sc, { seed = 7, story = {} } = {}) {
    this.sc = sc; this.story = story; this.out = {};
    this.rng = mulberry(seed);
    this.title = sc.title;
    const w = this.world = new World(sc.date);
    const P = sc.place || {};
    this.primary = P.primary || 'earth';
    // --- the anchor: a circular orbit that the whole scene rides on
    let pos, vel;
    if (this.primary === 'earth') {
      const u = siteDir(P.lat ?? 20, P.lon ?? -40, w.t), pole = poleDir();
      const east = norm(cross(pole, u)), north = cross(u, east), hd = (P.heading ?? 60) * deg;
      const head = norm(add(scale(east, Math.sin(hd)), scale(north, Math.cos(hd))));
      const r = R_EARTH + (P.alt ?? 420e3);
      pos = scale(u, r); vel = scale(head, Math.sqrt(GM_EARTH / r));
      if (P.lead) { const n = norm(cross(pos, vel)), a = P.lead * Math.sqrt(GM_EARTH / r) / r; pos = rotateAbout(pos, n, a); vel = rotateAbout(vel, n, a); }
    } else {
      const mv = this._moonVel(), n = norm(cross(w.moon, mv));
      if (this.primary === 'moon') {
        let ph = P.phase ?? 40;
        if (P.sunlit) { const sd = norm(sub(w.sun, w.moon)); let best = -9;     // start over the day side
          for (let a = 0; a < 360; a += 15) { const d = dot(norm(rotateAbout(scale(norm(w.moon), -1), n, a * deg)), sd); const fit = -Math.abs(d - 0.32); if (fit > best) { best = fit; ph = a; } } }   // low morning light: long shadows
        const u = norm(rotateAbout(scale(norm(w.moon), -1), n, ph * deg)), r = R_MOON + (P.alt ?? 120e3);
        const u2 = P.polar ? norm(rotateAbout(u, norm(cross(n, u)), 0)) : u;
        const head = P.polar ? n : norm(cross(n, u2));
        pos = add(w.moon, scale(u2, r)); vel = add(mv, scale(head, Math.sqrt(GM_MOON / r)));
      } else {          // 'yard': the stable point sixty degrees behind the Moon on its orbit
        pos = rotateAbout(w.moon, n, -60 * deg); vel = rotateAbout(mv, n, -60 * deg);
      }
    }
    const st = sc.station;
    this.station = w.add(makeEntity(SPECS[(st && st.spec) || 'buoy'], { name: (st && st.name) || P.name || 'Nav point', pos, vel, noHit: true, spin: 0,
      hidden: !st, model: st && st.model, anchor: true }));
    if (st && st.tumble) this.station.w = st.tumble.slice();
    this.station.q = this._frameQ(this.station);
    const start = sc.start || {};
    this.carrier = w.add(makeEntity(SPECS.carrier, { name: story.ship || 'RSN Windward', ...this.at(this.station, { along: -(start.behind ?? 20e3), up: start.up || 0, across: start.across || 0 }) }));
    this.carrier.q = this._frameQ(this.carrier);
    this.carrier.ctl = { throttle: 0, helm: false, order: 'manual', boost: SPECS.carrier.boost.cap, boostOn: false, pdcCool: 0 };
    this.cfg = { ship: this.carrier.name, station: this.station.name, site: P.site || null, alarm: 0 };
    this.raiders = []; this.items = []; this.movers = []; this.hazards = []; this.allies = [];
    this.fighter = null; this.craftKind = 'interceptor';
    this.fightersLeft = 3; this.fightersLost = 0; this.craftNames = { interceptor: ['Kite One', 'Kite Two', 'Kite Three'], tug: ['Mule One', 'Mule Two', 'Mule Three'] };
    this.playerCraft = 'carrier';
    this.escortOrder = 'attack';
    this.lockId = null; this.lockProgress = 0; this.missileCool = 0; this.flareCool = 0;
    this.lastCombatCall = -20; this.hullWarned = false; this.lastMissileWarn = -20;
    this.input = blankInput();
    this.time = 0; this.phase = 'play';
    this.flags = {}; this.comms = []; this.stats = {};
    this.drivenOff = 0; this.kills = 0; this.result = null; this.selected = null; this.pendingChoice = null;
    this.goal = null;                         // where the ship's helm is going: { pos, vel } or an entity
    this.beats = (sc.beats || []).map(b => ({ ...b }));
    if (sc.setup) sc.setup(this);
    this.steps = sc.steps(this);
    this.si = -1; this._next();
    w.events.length = 0;
  }

  // ---------------------------------------------------------------------------------------- building a scene
  _moonVel() { const s = this.world.nb.state; return [s[27] - s[21], s[28] - s[22], s[29] - s[23]]; }
  /** The body the scene circles: its place, speed, size and pull. */
  primaryState() {
    if (this.primary === 'earth') return { name: 'Earth', pos: [0, 0, 0], vel: [0, 0, 0], R: R_EARTH, mu: GM_EARTH };
    if (this.primary === 'moon') return { name: 'Moon', pos: this.world.moon, vel: this._moonVel(), R: R_MOON, mu: GM_MOON };
    return { name: 'Earth', pos: [0, 0, 0], vel: [0, 0, 0], R: R_EARTH, mu: GM_EARTH, far: true };
  }
  /** What the map is drawn round: the body below, or the yard itself when nothing is near. */
  mapBody() { const p = this.primaryState(); return p.far ? { pos: this.station.pos, R: 9e3, local: true } : { pos: p.pos, R: p.R }; }
  /** Local frame at an entity: up (away from the primary), along its path, across. */
  frame(e) { const p = this.primaryState(); return orbitFrame(sub(e.pos, p.pos), sub(e.vel, p.vel)); }
  _frameQ(e) { const f = this.frame(e); return qLook(f.along, f.up); }
  /** A place near `ref`, moving with it: metres along its path, up and across. */
  at(ref, { along = 0, up = 0, across = 0 } = {}) {
    const f = this.frame(ref);
    return { pos: add(ref.pos, add(add(scale(f.along, along), scale(f.up, up)), scale(f.across, across))), vel: ref.vel.slice() };
  }
  spawn(spec, props = {}, where = null) {
    const e = this.world.add(makeEntity(SPECS[spec], { ...props, ...(where || {}) }));
    if (!props.q) e.q = this._frameQ(e);
    if (e.team === 'raider') {
      e.state = e.state || 'approach'; e.stateT = 0; e.jinkPhase = this.rng() * 6;
      e.missiles = e.spec.missile ? e.spec.missile.count : 0;
      e.missileCool = 4 + this.rng() * 6;
      this.raiders.push(e);
    }
    if (e.kind === 'pod' || e.kind === 'crate' || e.kind === 'section' || props.item) this.items.push(e);
    if (e.kind === 'debris') this.hazards.push(e);
    return e;
  }
  /** Raiders arriving from `dist` metres away, from below and behind. */
  raid(n, { from = 24e3, names = null, near = null, tough = 1 } = {}) {
    const lead = near || this.prey()[0] || this.carrier, f = this.frame(lead), out = [];
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      const dir = norm(add(add(scale(f.along, -0.7), scale(f.up, -0.5 + 0.2 * (i >> 1))), scale(f.across, 0.4 * side)));
      const r = this.spawn('raider', { name: names ? names[i] : 'Raider ' + ['One', 'Two', 'Three', 'Four', 'Five', 'Six'][i], team: 'raider',
        pos: addScaled(lead.pos, dir, from + i * 1400), vel: lead.vel.slice(), q: qLook(scale(dir, -1), f.up) });
      r.hull *= tough; r.maxHull = r.hull;
      out.push(r);
    }
    this.world.emit('alarm');
    return out;
  }

  /** Put the captain straight at the controls of a craft that is already out (a drop-ship's flight deck): no launch rail. */
  pilot(spec, name, where) {
    const f = this.fighter = this.world.add(makeEntity(SPECS[spec], { name, ...where }));
    f.q = this._frameQ(f);
    f.ctl = { setSpeed: 0, assist: true, helm: false, refId: this.carrier.id };
    this.playerCraft = 'fighter'; this.craftKind = spec; this.carrier.ctl.helm = true; this.flags.launched = true;
    return f;
  }
  /** A ship that fights beside you. Small ones hunt raiders; a big one keeps its post and its turrets do the work. */
  ally(spec, props = {}, where = null) { const e = this.spawn(spec, { team: 'remnant', ally: true, ...props }, where); this.allies.push(e); return e; }

  // ---------------------------------------------------------------------------------------- facts for the display
  get player() { return this.playerCraft === 'fighter' && this.fighter ? this.fighter : this.carrier; }
  get cur() { return this.steps[this.si] || null; }
  get tau() { return 0; }
  get arrived() { return !!this.flags.arrived; }
  activeRaiders() { return this.raiders.filter(r => r.alive && r.state !== 'flee' && !r.gone); }
  /** What raiders go for: anything marked as prey that is still there. */
  prey() { return this.world.entities.filter(e => e.alive && e.prey && !e.hidden && !e.docked); }
  holdPoint() { const g = this._goal(); return g ? g.pos : this.carrier.pos; }
  refFor(e) {
    const s = this.cur;
    if (s && s.ref) { const r = s.ref(this); if (r && dist(r.pos, e.pos) < 40e3) return r; }
    const t = this.target();
    if (t && t !== e && t.team !== 'raider' && dist(t.pos, e.pos) < 15e3) return t;
    return this.carrier;
  }
  target() {
    const sel = this.selected && this.world.byId(this.selected);
    if (sel && sel.alive && !sel.gone && !sel.hidden) return sel;
    const s = this.cur, me = this.player;
    if (this.playerCraft === 'fighter') {
      const act = this.activeRaiders();
      if (act.length && this.craftKind === 'interceptor') return nearest(me, act);
      if (this.phase === 'return' || this.phase === 'landing') return this.carrier;
    }
    const t = s && s.aim ? s.aim(this) : null;
    if (t && t !== me) return t;
    return this.playerCraft === 'fighter' ? this.carrier : (this.station.hidden ? null : this.station);
  }
  cycleTarget(hostileOnly = false) {
    const me = this.player;
    const list = this.world.entities.filter(e => e.alive && !e.hidden && !e.gone && e !== me && (!hostileOnly || e.team === 'raider'));
    if (!list.length) return;
    list.sort((a, b) => dist(a.pos, me.pos) - dist(b.pos, me.pos));
    const i = list.findIndex(e => e.id === this.selected);
    this.selected = list[(i + 1) % list.length].id;
  }
  objectives() {
    return this.steps.filter((s, i) => i <= this.si && !s.silent).map(s => ({ text: typeof s.text === 'function' ? s.text(this) : s.text,
      done: !!s.done, failed: !!s.failed, active: s === this.cur }));
  }
  /** The panel at the top right: whatever this mission is counting. */
  panel() { return this.sc.panel ? this.sc.panel(this) : null; }
  /** Lines for the status box: height and orbit round whatever the scene circles. */
  navRows(me) {
    const p = this.primaryState(), r = sub(me.pos, p.pos), v = sub(me.vel, p.vel);
    if (p.far) return [['MOON', fmtKm(dist(me.pos, this.world.moon))], ['EARTH', fmtKm(len(me.pos))]];
    const el = elements(r, v, p.mu);
    return [['ALT', ((len(r) - p.R) / 1000).toFixed(0) + ' km'], ['ORBIT', ((el.periAlt + R_EARTH - p.R) / 1000).toFixed(0) + ' × ' + ((el.apoAlt + R_EARTH - p.R) / 1000).toFixed(0) + ' km']];
  }
  orbitOf(e) { const p = this.primaryState(), el = elements(sub(e.pos, p.pos), sub(e.vel, p.vel), p.mu); return { peri: el.periAlt + R_EARTH - p.R, apo: el.apoAlt + R_EARTH - p.R, el }; }
  where(me) { if (this.primary !== 'earth') return this.primary === 'moon' ? 'LUNAR ORBIT' : 'EARTH-MOON L5'; const ll = latLonOf(me.pos, this.world.t);
    return `${Math.abs(ll.lat).toFixed(1)}°${ll.lat >= 0 ? 'N' : 'S'}  ${Math.abs(ll.lon).toFixed(1)}°${ll.lon >= 0 ? 'E' : 'W'}`; }
  hint(k) {
    const s = this.cur, me = this.player;
    if (this.phase === 'done') return '';
    if (this.flags.launching) return 'Launch rail has you';
    if (this.phase === 'landing') return 'Landing rail has you';
    if (this.canLaunch()) return `${k('L')} launch in ${this.craftKind === 'tug' ? 'a tug' : 'an interceptor'}`;
    if (me.ctl.helm) return `Helm is flying · ${k('H')} take it back` + (this.maxWarp() > 1 ? ` · ${k('.')} faster` : '');
    if (s && s.hint) { const h = s.hint(this, k); if (h) return h; }
    if (this.playerCraft === 'carrier') return `${k('1')} face target · ${k('2')} face backwards to brake · ${k('W')}${k('S')} drive · ${k('H')} helm`;
    if (this.phase === 'return') return `Fly to the port side of ${this.cfg.ship}, slower than 45 m/s · ${k('H')} helm`;
    return `${k('W')}${k('S')} speed · mouse to steer · ${k('H')} helm`;
  }
  maxWarp() {
    if (this.phase === 'done' || this.phase === 'landing' || this.flags.launching || this.pendingChoice) return 1;
    if (this.activeRaiders().length) return this.playerCraft === 'carrier' ? 2 : 1;
    const s = this.cur; if (s && s.warp) return s.warp;
    return this.playerCraft === 'carrier' ? 8 : 4;
  }
  say(who, text, kind = 'crew') { const m = { who, text, kind, t: this.time }; this.comms.push(m); this.world.emit('comm', m); }

  // ---------------------------------------------------------------------------------------- player actions
  canLaunch() { return this.playerCraft === 'carrier' && !!this.flags.canLaunch && this.fightersLeft > 0 && !this.flags.launching && this.phase === 'play'; }
  launch() {
    if (!this.canLaunch()) return false;
    const c = this.carrier, kind = this.craftKind, n = 3 - this.fightersLeft;
    this.fightersLeft--;
    const f = this.fighter = this.world.add(makeEntity(SPECS[kind], { name: this.craftNames[kind][n], kinematic: true }));
    const fSpec = SPECS[kind];
    f.ctl = {
      setSpeed: 0, assist: true, helm: c.ctl.helmWanted || false, refId: c.id,
      missiles: fSpec.missile ? fSpec.missile.count : 0,
      flares: fSpec.flares || 0,
      boost: fSpec.boost ? fSpec.boost.cap : 0,
      boostOn: false,
    };
    this.flags.launching = { t: 0 }; this.flags.launched = true;
    this.playerCraft = 'fighter'; c.ctl.helm = true; this.selected = null;
    this._ride(f, 0);
    this.world.emit('launch', { id: f.id });
    this.say('Chief Lindqvist', `${f.name}, the bay is yours. Rail is hot.`);
    return true;
  }
  toggleHelm() { const c = this.player.ctl; c.helm = !c.helm; this.carrier.ctl.helmWanted = c.helm; return c.helm; }
  toggleAssist() { if (this.fighter) { this.fighter.ctl.assist = !this.fighter.ctl.assist; return this.fighter.ctl.assist; } return true; }
  order(o) { if (this.playerCraft === 'carrier') { this.carrier.ctl.order = o; this.carrier.ctl.helm = false; } }
  setEscortOrder(o) { if (o === 'cover' || o === 'attack' || o === 'hold') this.escortOrder = o; }
  fireMissile() {
    const p = this.player, M = p && p.spec.missile;
    if (!p || !p.alive || !M || !p.ctl || p.ctl.missiles <= 0 || this.missileCool > 0) return false;
    const tgt = this.lockId ? this.world.byId(this.lockId) : this.target();
    if (!tgt || !tgt.alive || tgt.team === p.team || this.lockProgress < 0.99) return false;
    this.world.fireMissile(p, tgt, M);
    p.ctl.missiles--;
    this.lockProgress = 0;
    this.missileCool = 1.1;
    return true;
  }
  deployFlare() {
    const p = this.player;
    if (!p || !p.alive || !p.ctl || !p.ctl.flares || p.ctl.flares <= 0 || this.flareCool > 0) return false;
    this.world.deployFlare(p);
    p.ctl.flares--;
    this.flareCool = 1.2;
    return true;
  }
  /** Answer the question on the screen. */
  choose(i) {
    const c = this.pendingChoice; if (!c) return;
    const o = c.options[i] || c.options[0];
    this.pendingChoice = null;
    this.out[c.id] = o.key;
    if (o.set) Object.assign(this.out, o.set);
    this.say('Captain', o.label, 'you');
    for (const l of o.reply || []) this.say(l[0], l[1], l[2] || 'crew');
    if (o.then) o.then(this);
    c.step.chosen = true;
  }

  // ---------------------------------------------------------------------------------------- one step of the mission
  step(dt = DT) {
    if (this.pendingChoice) return;                       // the world waits for the captain's answer
    const w = this.world;
    this.time += dt;
    if (this.missileCool > 0) this.missileCool = Math.max(0, this.missileCool - dt);
    if (this.flareCool > 0) this.flareCool = Math.max(0, this.flareCool - dt);
    this._beats();
    this._stepTick(dt);
    this._flyCarrier(dt);
    this._flyFighter(dt);
    for (const r of this.raiders) this._flyRaider(r, dt);
    for (const a of this.allies) this._flyAlly(a, dt);
    this._pdcTick(dt);
    this._updateLock(dt);
    for (const e of w.entities) if (e.gunCool > 0) e.gunCool -= dt;
    w.step(dt, () => {
      if (this.station.spin !== undefined) this.station.spin += dt * 0.105;
      if (!this.sc.station || !this.sc.station.tumble) this.station.q = this._frameQ(this.station);
      for (const mv of this.movers) mv.place(this, mv.e, dt);
      for (const it of this.items) if (it.heldBy && it.alive) { const h = it.heldBy; it.pos = add(h.pos, qRot(h.q, [0, -4, 16 + it.slot * 14 + (it.spec.radius > 20 ? it.spec.radius + 6 : 0)])); it.vel = h.vel.slice(); it.q = h.q.slice(); }
      if (this.flags.launching) this._ride(this.fighter, dt);
      if (this.phase === 'landing' || (this.phase === 'done' && this.landing)) this._land(dt);
    });
    this._collide(dt);
    this._watch();
    this._combatCallouts();
    if (this.phase !== 'done') {
      const why = (this.carrier.hull <= 0 && 'The ship is lost.') || (this.sc.lose && this.sc.lose(this));
      if (why) this._finish(false, why);
    }
  }

  _beats() {
    for (const b of this.beats) {
      if (b.done) continue;
      if (b.when ? !b.when(this) : this.time < (b.t || 0)) continue;
      if (b.after && !(b.armed = b.armed || this.time)) continue;
      if (b.after && this.time < b.armed + b.after) continue;
      b.done = true;
      const line = typeof b.say === 'function' ? b.say(this) : b.say;      // a line can depend on how things have gone
      if (line) this.say(line[0], line[1], line[2] || 'crew');
      if (b.do) b.do(this);
    }
  }
  _next() {
    this.si++;
    const s = this.cur;
    if (!s) { this._finish(!this.steps.some(x => x.failed && x.critical !== false)); return; }
    if (s.lazy) { this.steps[this.si] = s.lazy(this); return this._next2(); }
    s.t0 = this.time;
    if (s.begin) s.begin(this);
    this.selected = null;
  }
  _next2() { const s = this.cur; s.t0 = this.time; if (s.begin) s.begin(this); this.selected = null; }
  _stepTick(dt) {
    const s = this.cur;
    if (!s || this.phase === 'done') return;
    const r = s.tick(this, dt);
    if (r) { s.done = true; s.failed = r === 'fail'; if (s.end) s.end(this, r); this.world.emit('step', { text: s.text, failed: s.failed }); this._next(); }
  }
  _goal() {
    // The goal is worked out afresh every step, so the ship stays with whatever it was sent to as that moves round
    // its orbit. With nothing to go to, the ship keeps the place it has beside the scene's anchor.
    const s = this.cur, c = this.carrier;
    if (s && s.shipGoal) { this.goalStep = s; this.adrift = false; }
    if (this.adrift) return (this.goal = { pos: c.pos, vel: c.vel });
    const g = this.goalStep ? this.goalStep.shipGoal(this) : null;
    if (g) { this.holdOff = null; return (this.goal = g); }
    if (!this.holdOff) { const f = this.frame(this.station), r = sub(c.pos, this.station.pos); this.holdOff = { along: dot(r, f.along), up: dot(r, f.up), across: dot(r, f.across) }; this.goalStep = null; }
    return (this.goal = this.at(this.station, this.holdOff));
  }

  // ---------------------------------------------------------------------------------------- your ship
  _flyCarrier(dt) {
    const c = this.carrier, ctl = c.ctl, mine = this.playerCraft === 'carrier', s = this.cur;
    const g = this._goal() || { pos: c.pos, vel: c.vel };
    const rel = sub(g.pos, c.pos), range = len(rel), relV = sub(c.vel, g.vel);
    c.nav = { range, closing: range > 1 ? dot(relV, norm(rel)) : 0, burning: ctl.throttle > 0.05 };
    if (c.hull < c.spec.hull && this.time - c.lastHit > 20) c.hull = Math.min(c.spec.hull, c.hull + 4 * dt);
    if (ctl.helm || !mine) {
      if (s && s.shipHelm && mine) { s.shipHelm(this, dt); ctl.throttle = c.throttle; return; }
      const f = this.frame(c);
      if (!this.adrift && this.goalStep !== s && range < 4000) {
        // keeping station: once she has arrived, thrusters all round hold her beside what she came to
        const a = add(scale(rel, 0.04), scale(relV, -0.4)), L = len(a);
        c.acc = L > 2.5 ? scale(a, 2.5 / L) : a; c.throttle = 0; ctl.throttle = 0;
        turnToward(c, ratesToFace(c, g.face || f.along, 1.2), dt);
        return;
      }
      const nav = helmGoTo(c, g.pos, g.vel, dt, g.face || f.along);
      c.nav = nav; ctl.throttle = c.throttle; return;
    }
    const inp = this.input;
    if (inp.pitch || inp.yaw || inp.roll) ctl.order = 'manual';
    ctl.throttle = clamp(ctl.throttle + inp.thrust * 0.6 * dt, 0, 1);
    if (inp.cut) ctl.throttle = 0;
    if (inp.full) ctl.throttle = 1;
    let face = null;
    const t = this.target(), p = this.primaryState();
    const base = t ? t.vel : p.vel;
    if (ctl.order === 'target' && t) face = sub(t.pos, c.pos);
    else if (ctl.order === 'retro') { const tv = sub(c.vel, base); if (len(tv) > 0.5) face = scale(tv, -1); }
    else if (ctl.order === 'pro') { const tv = sub(c.vel, base); if (len(tv) > 0.5) face = tv; }
    capitalManual(c, inp, ctl.throttle, dt, face);
    const B = c.spec.boost;
    if (B) {
      if (inp.boost && ctl.boost > 0.15 && ctl.throttle > 0.05) {
        ctl.boostOn = true;
        ctl.boost = Math.max(0, ctl.boost - B.rate * dt);
        c.acc = scale(c.acc, B.mult);
      } else {
        ctl.boostOn = false;
        ctl.boost = Math.min(B.cap, ctl.boost + B.regen * dt);
      }
    }
  }

  // ---------------------------------------------------------------------------------------- the small craft
  _flyFighter(dt) {
    const f = this.fighter;
    if (!f || !f.alive || f.kinematic) return;
    const ctl = f.ctl, S = f.spec, inp = this.input, t = this.time;
    if (f.hull < S.hull && t - f.lastHit > S.regenDelay) f.hull = Math.min(S.hull, f.hull + S.regen * dt);
    if (this.phase === 'return') {
      const gate = add(this.carrier.pos, qRot(this.carrier.q, this.carrier.spec.hangarApproach));
      if (dist(gate, f.pos) < 140 && len(sub(f.vel, this.carrier.vel)) < 45) { this._startLanding(); return; }
    }
    const ref = this.refFor(f);
    if (ref.id !== ctl.refId) { ctl.refId = ref.id; ctl.setSpeed = clamp(dot(sub(f.vel, ref.vel), qRot(f.q, FWD)), -150, S.maxSetSpeed); }
    if (ctl.helm) { this._fighterHelm(f, dt); return; }
    turnToward(f, stickRates(f, inp.pitch, inp.yaw, inp.roll), dt);
    if (ctl.assist) {
      ctl.setSpeed = clamp(ctl.setSpeed + inp.thrust * 320 * dt, -150, S.maxSetSpeed);
      if (inp.cut) ctl.setSpeed = 0;
      if (inp.full) ctl.setSpeed = S.maxSetSpeed;
      smallCraftDrive(f, add(ref.vel, qRot(f.q, [inp.strafeX * S.lateralSpeed, inp.strafeY * S.lateralSpeed, -ctl.setSpeed])));
    } else {
      smallCraftManual(f, inp.thrust, inp.strafeX, inp.strafeY);
      ctl.setSpeed = clamp(dot(sub(f.vel, ref.vel), qRot(f.q, FWD)), -150, S.maxSetSpeed);
    }
    if (inp.fire && S.gun) tryFire(this.world, f, dt, this.rng);
    if (inp.fireMissile) this.fireMissile();
    if (inp.flare) this.deployFlare();
    const B = S.boost;
    if (B) {
      if (inp.boost && ctl.boost > 0.15 && (inp.thrust > 0 || ctl.setSpeed > 20)) {
        ctl.boostOn = true;
        ctl.boost = Math.max(0, ctl.boost - B.rate * dt);
        f.acc = scale(f.acc, B.mult);
      } else {
        ctl.boostOn = false;
        ctl.boost = Math.min(B.cap, ctl.boost + B.regen * dt);
      }
    }
  }

  /** The crew's flight computer for the small craft. The step in hand says what it is after. */
  _fighterHelm(f, dt) {
    const S = f.spec, act = this.activeRaiders(), s = this.cur, vmax = Math.min(1150, S.maxSetSpeed), acc = S.revAcc * 0.9;
    let want, face, fire = false;
    const sel = this.selected && this.world.byId(this.selected);
    const tgt = S.gun ? ((sel && sel.team === 'raider' && act.includes(sel)) ? sel : (act.length ? nearest(f, act) : null)) : null;
    const g = this.phase !== 'return' && s && s.craftGoal ? s.craftGoal(this, f) : null;
    if (tgt && this.phase !== 'return') {
      const rel = sub(tgt.pos, f.pos), range = len(rel);
      if (range > 2600) { want = add(tgt.vel, closingVelocity(rel, vmax, acc, 700)); const need = sub(want, f.vel); face = len(need) > 30 ? need : rel; }
      else { const aim = sub(leadPoint(f, tgt, S.gun.speed), f.pos); want = add(tgt.vel, closingVelocity(rel, 240, 30, 260)); face = aim;
        fire = range < 1600 && noseError(f, aim) < 0.004 + 0.3 * tgt.spec.radius / range; }
    } else if (g && g.shoot && S.gun) {
      const rel = sub(g.shoot.pos, f.pos), range = len(rel), aim = sub(leadPoint(f, g.shoot, S.gun.speed), f.pos);
      want = add(g.vel || this.carrier.vel, closingVelocity(sub(g.pos || f.pos, f.pos), 300, acc)); face = aim;
      fire = range < 2600 && noseError(f, aim) < 0.006 + 0.5 * g.shoot.spec.radius / range;
    } else if (g) {
      const rel = sub(g.pos, f.pos), d = len(rel);
      want = add(g.vel, closingVelocity(rel, g.vmax || vmax, acc, g.standoff || 0));
      const need = sub(want, f.vel);
      face = len(need) > 25 ? need : (g.face ? sub(g.face, f.pos) : (d > 40 ? rel : qRot(f.q, FWD)));
      if (g.face && d < (g.standoff || 0) * 1.5 + 200) face = sub(g.face, f.pos);
    } else {
      const home = this.phase === 'return';
      const p = home ? add(this.carrier.pos, qRot(this.carrier.q, this.carrier.spec.hangarApproach)) : this.at(this.carrier, { across: -900 }).pos;
      const rel = sub(p, f.pos);
      want = add(this.carrier.vel, closingVelocity(rel, vmax, acc));
      const need = sub(want, f.vel);
      face = len(need) > 30 ? need : (len(rel) > 60 ? rel : sub(this.carrier.pos, f.pos));
    }
    smallCraftDrive(f, want);
    turnToward(f, ratesToFace(f, face, 5), dt);
    f.ctl.setSpeed = clamp(dot(sub(f.vel, this.refFor(f).vel), qRot(f.q, FWD)), -150, S.maxSetSpeed);
    if (fire) tryFire(this.world, f, dt, this.rng);
  }

  _ride(f, dt) {
    const L = this.flags.launching, c = this.carrier, T = 3.2;
    L.t += dt;
    const u = clamp(L.t / T, 0, 1), x = u * u * (3 - 2 * u);
    const m = c.spec.hangarMouth, out = [m[0] + 8 - x * 150, m[1], m[2]];
    const speed = (6 * u * (1 - u)) * 150 / T;
    f.pos = add(c.pos, qRot(c.q, out));
    f.vel = add(c.vel, qRot(c.q, [-speed, 0, 0]));
    f.q = qLook(qRot(c.q, [-1, 0, 0]), qRot(c.q, [0, 1, 0]));
    f.w = [0, 0, 0];
    if (u >= 1) {
      this.flags.launching = null; f.kinematic = false; this.flags.clearUntil = this.time + 1.6;
      f.ctl.refId = c.id; f.ctl.setSpeed = 40;
      this.say('Chief Lindqvist', `${f.name}, you are clear of the bay.`);
    }
  }
  /** After a landing with more of the mission to come: the captain is back on the bridge. */
  boardShip() {
    const f = this.fighter;
    if (f && this.playerCraft === 'fighter') { f.alive = false; f.hidden = true; this.fightersLeft++; }
    this.playerCraft = 'carrier'; this.phase = 'play'; this.landing = null; this.flags.canLaunch = null; this.selected = null;
    this.carrier.ctl.helm = !!this.carrier.ctl.helmWanted;
    this.world.emit('aboard');
  }
  _startLanding() {
    const f = this.fighter, c = this.carrier;
    this.phase = 'landing'; f.kinematic = true;
    this.landing = { t: 0, from: qRot([-c.q[0], -c.q[1], -c.q[2], c.q[3]], sub(f.pos, c.pos)) };
    this.say('Chief Lindqvist', `${f.name}, we have you. Hands off, the rail will bring you in.`);
  }
  _land(dt) {
    const f = this.fighter, c = this.carrier, L = this.landing, T = 5;
    L.t += dt;
    const u = clamp(L.t / T, 0, 1), x = u * u * (3 - 2 * u);
    const m = c.spec.hangarMouth, to = [m[0] + 8, m[1], m[2]];
    const p = [L.from[0] + (to[0] - L.from[0]) * x, L.from[1] + (to[1] - L.from[1]) * x, L.from[2] + (to[2] - L.from[2]) * x];
    f.pos = add(c.pos, qRot(c.q, p)); f.vel = c.vel.slice();
    f.q = qLook(qRot(c.q, [1, 0, 0]), qRot(c.q, [0, 1, 0]));
    f.w = [0, 0, 0]; f.acc = [0, 0, 0]; f.throttle = 0;
    if (u >= 1 && !this.flags.landed) { this.flags.landed = true; this.world.emit('landed'); }
  }

  // ---------------------------------------------------------------------------------------- the raiders
  _flyRaider(r, dt) {
    if (!r.alive || r.gone) return;
    const S = r.spec, t = this.time, prey = this.prey();
    const f0 = this.frame(this.carrier);
    r.stateT += dt;
    const maxHull = r.maxHull || S.hull;
    if (r.state !== 'flee' && (r.hull <= maxHull * S.breakOffAt || this.flags.raidersLeave)) {
      const beaten = r.hull <= maxHull * S.breakOffAt;
      r.state = 'flee'; r.stateT = 0; r.beaten = beaten;
      r.fleeDir = norm(add(add(scale(f0.along, -0.6), scale(f0.up, -0.6)), scale(f0.across, this.rng() - 0.5)));
      if (beaten) { this.drivenOff++; this.world.emit('breakoff', { id: r.id }); if (this.sc.onBreakOff) this.sc.onBreakOff(this, r); }
    }
    if (r.state === 'flee') {
      smallCraftDrive(r, addScaled(this.carrier.vel, r.fleeDir, 700), 0.8);
      turnToward(r, ratesToFace(r, r.fleeDir), dt);
      if (r.stateT > 22) { r.gone = true; r.hidden = true; r.alive = false; }
      return;
    }
    const pl = this.fighter && this.fighter.alive && !this.fighter.kinematic ? this.fighter : null;
    let target = (r.preyId && prey.find(e => e.id === r.preyId)) || nearest(r, prey) || pl || this.carrier;
    r.preyId = target.id;
    if (pl && target !== pl && r.state !== 'duel' && r.state !== 'approach') {
      const dpl = dist(pl.pos, r.pos);  // peel off to make a close firing pass at the player, so the captain sees the enemy up close
      if ((t - r.lastHit < 1.2 && dpl < 3000 && this.rng() < 0.1) || (dpl < 2000 && this.rng() < 0.025)) { r.state = 'duel'; r.stateT = 0; }
    }
    if (r.state === 'duel' && (!pl || r.stateT > 9)) { r.state = 'attack'; r.stateT = 0; }
    if (r.state === 'duel') target = pl;
    let want, face, fire = false;
    const rel = sub(target.pos, r.pos), range = len(rel), big = target.spec.radius > 100, reach = big ? target.spec.radius + 230 : 0;
    if (r.state === 'approach') {
      want = add(target.vel, closingVelocity(rel, 520, 18, 1200 + reach)); face = rel;
      if (range < 1500 + reach) { r.state = 'attack'; r.stateT = 0; if (!this.flags.hail) { this.flags.hail = true; if (this.sc.onHail) this.sc.onHail(this, r); } }
    } else if (r.state === 'attack' || r.state === 'duel') {
      const aim = sub(leadPoint(r, target, S.gun.speed), r.pos);
      want = add(target.vel, r.state === 'duel' ? closingVelocity(rel, 190, 14, 150) : scale(norm(rel), big ? 95 : 115)); face = aim;
      fire = range < 1500 + reach && noseError(r, aim) < 0.06;
      if (r.state === 'attack' && (range < 330 + reach * 0.6 || r.stateT > 16)) {
        r.state = 'break'; r.stateT = 0;
        const perp = anyPerp(norm(rel)), ang = this.rng() * 6.283;
        r.breakOff = scale(norm(add(scale(norm(rel), 0.6), rotateAbout(perp, norm(rel), ang))), 1500 + reach);
      }
    } else {
      const rel2 = sub(add(target.pos, r.breakOff), r.pos);
      want = add(target.vel, closingVelocity(rel2, 210, 16)); face = len(rel2) > 300 ? rel2 : rel;
      if (len(rel2) < 300 || r.stateT > 11) { r.state = 'attack'; r.stateT = 0; }
    }
    if (t - r.lastHit < 1.6) {
      const p = anyPerp(norm(rel)), q = cross(norm(rel), p), a = t * 2.2 + r.jinkPhase;
      want = add(want, add(scale(p, Math.cos(a) * 80), scale(q, Math.sin(a * 1.3) * 80)));
    }
    smallCraftDrive(r, want, 0.8);
    turnToward(r, ratesToFace(r, face), dt);
    if (fire) tryFire(this.world, r, dt, this.rng);
    if (r.missileCool > 0) r.missileCool -= dt;
    const RM = S.missile;
    if (RM && r.missiles > 0 && r.missileCool <= 0 && (r.state === 'attack' || r.state === 'duel') && range > 700 && range < 4200 && noseError(r, rel) < 0.25) {
      r.missiles--;
      r.missileCool = RM.cool;
      this.world.fireMissile(r, target, RM);
      if (target === this.player && this.time - this.lastMissileWarn > 10) {
        this.lastMissileWarn = this.time;
        this.say('Lt. Reyes', 'Incoming missile! Pop flares [C] or hit boost!', 'alert');
      }
    }
  }

  // ---------------------------------------------------------------------------------------- friends
  _flyAlly(e, dt) {
    if (!e.alive || e.idle) return;
    const S = e.spec, act = this.activeRaiders();
    let tgt = null;
    if (this.escortOrder !== 'hold' && act.length) {
      if (this.escortOrder === 'cover') {
        const vip = this.movers.find(m => m.e.alive && m.e.team === 'remnant')?.e || this.carrier;
        tgt = nearest(vip, act);
      } else {
        const sel = this.selected && this.world.byId(this.selected);
        tgt = (sel && sel.team === 'raider' && act.includes(sel)) ? sel : nearest(e, act);
      }
    }
    if (S.turret) {                       // a capital ship: it is held on its post by a mover; the guns track alone
      const T = S.turret;
      if (tgt && e.gunCool <= 0 && dist(tgt.pos, e.pos) < T.range) {
        e.gunCool = 1 / T.rate; e.gunSide = -(e.gunSide || 1);
        const muzzle = add(e.pos, qRot(e.q, [e.gunSide * 26, 30, -60 * e.gunSide]));
        let dir = norm(sub(leadPoint({ pos: muzzle, vel: e.vel }, tgt, T.speed), muzzle));
        const p = anyPerp(dir), q = cross(dir, p), a = this.rng() * 6.283, r = Math.sqrt(this.rng()) * T.spread;
        dir = norm(add(dir, add(scale(p, Math.cos(a) * r), scale(q, Math.sin(a) * r))));
        this.world.fire(e, dir, T, muzzle);
      }
      return;
    }
    let want, face, fire = false;
    if (tgt) {
      const rel = sub(tgt.pos, e.pos), range = len(rel);
      if (range > 2200) { want = add(tgt.vel, closingVelocity(rel, 560, S.revAcc * 0.9, 700)); face = rel; }
      else { const aim = sub(leadPoint(e, tgt, S.gun.speed), e.pos); want = add(tgt.vel, closingVelocity(rel, 160, 16, 520)); face = aim; fire = range < 1500 && noseError(e, aim) < 0.05; }
    } else {
      const p = e.post ? e.post(this) : this.at(this.carrier, { across: 1400, up: 300 }), rel = sub(p.pos, e.pos);
      want = add(p.vel, closingVelocity(rel, 300, 14)); face = len(rel) > 200 ? rel : qRot(e.q, FWD);
    }
    smallCraftDrive(e, want, 0.8);
    turnToward(e, ratesToFace(e, face), dt);
    if (fire) tryFire(this.world, e, dt, this.rng);
  }

  _pdcTick(dt) {
    const defenders = [this.carrier, ...this.allies].filter(e => e && e.alive && e.spec.pdc);
    for (const d of defenders) {
      d.pdcCool = Math.max(0, (d.pdcCool || 0) - dt);
      if (d.pdcCool > 0) continue;
      const P = d.spec.pdc;
      // 1. Intercept incoming enemy missiles first
      const m = this.world.missiles.find(ms => ms.team !== d.team && dist(ms.pos, d.pos) < P.range);
      if (m) {
        d.pdcCool = 1 / P.rate;
        m.hp -= 3;
        const dir = norm(sub(leadPoint(d, m, P.speed), d.pos));
        this.world.fire(d, dir, { ...P, pdc: true }, d.pos);
        continue;
      }
      // 2. Otherwise shred small rubble that is on course to hit the ship. Big chunks are too much for the PDCs and
      //    must still be flown around, and practice targets (no damage) are left for the pilot.
      const h = this.hazards.find(hz => hz.alive && !hz.hidden && hz.dmg !== 0 && (hz.size || 1) <= PDC_MAX_SIZE &&
        dist(hz.pos, d.pos) < P.range * 0.75 && onCollisionCourse(hz, d, 60 + hz.spec.radius * (hz.size || 1) + (d === this.carrier ? 190 : d.spec.radius)));
      if (h) {
        d.pdcCool = 1 / P.rate;
        const dir = norm(sub(leadPoint(d, h, P.speed), d.pos));   // lead the rubble so the tracers meet it
        this.world.fire(d, dir, { ...P, pdc: true }, d.pos);
      }
    }
  }

  _updateLock(dt) {
    const p = this.player, M = p && p.spec.missile;
    if (!p || !p.alive || !M || !p.ctl || p.ctl.missiles <= 0 || this.missileCool > 0) {
      this.lockId = null; this.lockProgress = 0; return;
    }
    const tgt = this.target();
    if (!tgt || !tgt.alive || tgt.team === p.team) { this.lockId = null; this.lockProgress = 0; return; }
    const rel = sub(tgt.pos, p.pos), r = len(rel);
    const inCone = r > 1 && r <= M.lockRange && noseError(p, rel) <= M.lockCone;
    if (!inCone) {
      this.lockId = tgt.id;
      this.lockProgress = Math.max(0, this.lockProgress - dt * 0.9);
      return;
    }
    if (this.lockId !== tgt.id) { this.lockId = tgt.id; this.lockProgress = 0; }
    const prev = this.lockProgress;
    this.lockProgress = Math.min(1, this.lockProgress + dt / M.lockTime);
    if (prev < 1 && this.lockProgress >= 1) this.world.emit('lock', { id: p.id, targetId: tgt.id });
  }

  _combatCallouts() {
    if (!this.carrier || !this.carrier.alive) return;
    if (!this.hullWarned && this.carrier.hull < this.carrier.spec.hull * 0.45) {
      this.hullWarned = true;
      this.say('Chief Lindqvist', 'Hull integrity below forty-five percent. Hold her together, Captain.', 'crew');
    }
    if (this.time - this.lastCombatCall < 16) return;
    for (const ev of this.world.events) {
      if (ev.type === 'destroyed' && ev.kind === 'raider') {
        this.lastCombatCall = this.time;
        this.say('Cmdr. Okafor', 'Splash one raider. Stay sharp.', 'crew');
        break;
      }
    }
  }

  // ---------------------------------------------------------------------------------------- things that bump
  _collide() {
    const c = this.carrier, f = this.fighter && this.fighter.alive && !this.fighter.kinematic ? this.fighter : null;
    for (const h of this.hazards) {
      if (!h.alive) continue;
      for (const e of f ? [c, f] : [c]) {
        const reach = (e === c ? 60 : e.spec.radius) + h.spec.radius * (h.size || 1);
        // the ship is long and thin: test against its centre line
        let d;
        if (e === c) { const l = qRot([-c.q[0], -c.q[1], -c.q[2], c.q[3]], sub(h.pos, c.pos)); d = Math.hypot(l[0], l[1], Math.max(0, Math.abs(l[2]) - 190)); }
        else d = dist(h.pos, e.pos);
        if (d < reach) {
          h.alive = false;
          this.world.emit('destroyed', { id: h.id, kind: 'debris', name: 'debris', pos: h.pos.slice() });
          this.world.damage(e, (h.dmg || 260) * (e === c ? 1 : 0.25), null);
          this.stats.struck = (this.stats.struck || 0) + 1;
        }
      }
      if (dist(h.pos, c.pos) > 60e3) { h.alive = false; h.hidden = true; }
    }
    this._bumpBodies();
  }

  // A craft cannot pass through a solid body. We resolve the player's own craft against the substantial bodies
  // (stations, arks, the yard, wrecks and other ships): push it back to just touching, cancel the speed going into
  // the hull so it slides along instead, and count a hard contact as a crash that damages the hull. Only the player's
  // craft is resolved; scripted craft keep to their paths. The crew's helm holds well clear, so in normal play this
  // only bites when someone drives into something.
  _bumpBodies() {
    // Only the carrier is resolved. The small craft (interceptor, tug) must nuzzle up to the yard, the arks and the
    // lifters to dock, tow and land, so giving them a hard shell would block their own work; the carrier is the big
    // ship a player drives into things.
    const c = this.carrier;
    if (!c.alive || c.kinematic) return;
    for (const { p, pr, half, big } of [{ p: c, pr: 60, half: 190, big: 45 }]) {
      for (const o of this.world.entities) {
        if (o === p || o === this.carrier && p !== this.carrier || o === this.fighter || !o.alive || o.hidden || o.heldBy) continue;
        const or = o.spec.radius;
        if (or < big) continue;                         // only substantial bodies have a presence worth resolving
        let cp = p.pos;                                 // the long carrier is tested against its centre line (a capsule)
        if (half > 0) { const l = qRot([-p.q[0], -p.q[1], -p.q[2], p.q[3]], sub(o.pos, p.pos)); cp = add(p.pos, qRot(p.q, [0, 0, clamp(l[2], -half, half)])); }
        const rel = sub(cp, o.pos), dl = len(rel), reach = pr + or;
        if (dl >= reach || dl < 1e-6) continue;
        const n = scale(rel, 1 / dl);                   // unit normal, from the body out toward the craft
        p.pos = addScaled(p.pos, n, reach - dl);        // lift the craft back out to just touching
        const into = dot(sub(p.vel, o.vel), n);         // closing speed relative to the body (negative = into the hull)
        if (into < 0) {
          p.vel = addScaled(p.vel, n, -into);           // cancel the inward speed; any sideways speed is kept
          const vc = -into;
          if (vc > 10) {                                // a hard contact is a crash: damage grows with the closing speed
            this.world.damage(p, Math.min(1200, (vc - 10) * 8), null);
            this.world.emit('bump', { id: p.id, kind: p.kind, pos: cp.slice(), vc });
            this.stats.bumped = (this.stats.bumped || 0) + 1;
          }
        }
      }
    }
  }

  _watch() {
    for (const ev of this.world.events) {
      if (ev.seen) continue;
      ev.seen = true;
      if (ev.type === 'destroyed') {
        const e = this.world.byId(ev.id);
        if (e && e.team === 'raider') { this.kills++; if (e.state === 'flee') this.out.firedOnFleeing = true; else this.drivenOff++; if (this.sc.onKill) this.sc.onKill(this, e); }
        if (e && e === this.fighter) {
          this.fightersLost++; this.playerCraft = 'carrier'; this.selected = null;
          if (this.phase !== 'done') { this.phase = 'play'; this.landing = null; }   // a finished mission stays finished
          this.flags.launching = null;
          this.carrier.ctl.helm = !!this.carrier.ctl.helmWanted;
          for (const it of this.items) if (it.heldBy === e) it.heldBy = null;
          this.say('Cmdr. Okafor', `${ev.name} is gone! Your pod is aboard, Captain.` + (this.fightersLeft ? ' The next one is on the rail.' : ''), 'alert');
          this.flags.canLaunch = this.fightersLeft > 0 ? this.craftKind : null;
        }
        if (this.sc.onLost && e) this.sc.onLost(this, e);
      }
    }
  }

  _finish(success, why = '') {
    if (this.phase === 'done') return;
    this.phase = 'done';
    const r = this.result = { success, why, time: this.time, drivenOff: this.drivenOff, kills: this.kills, fightersLost: this.fightersLost,
      landed: !!this.flags.landed, out: this.out, stats: this.stats };
    if (this.sc.result) Object.assign(r, this.sc.result(this, r));
    this.world.emit('finished', r);
  }
}

// ============================================================================================ the steps of a mission
// Each maker returns one step: { text, tick(m, dt) -> true | 'fail' | falsy, ...what the helm needs to fly it }.

/** Bring the ship to hold `standoff` metres behind something, nearly at rest beside it. */
export function reach(text, to, { standoff = 3000, range = 1500, speed = 20, side = 'along', sign = -1, warp = 8, giveUp = null } = {}) {
  const point = m => { const t = to(m); return t.spec ? { ...m.at(t, { [side]: sign * (standoff + (t.spec.radius > 100 ? 0 : 0)) }), ref: t } : t; };
  return { text, warp, aim: m => { const t = to(m); return t.spec ? t : null; }, shipGoal: point,
    tick(m) { const g = point(m), c = m.carrier; if (dist(g.pos, c.pos) < range && len(sub(c.vel, g.vel)) < speed) { m.flags.arrived = true; c.ctl.helm = true; return true; }
      if (giveUp && giveUp(m)) { this.text += ''; return 'fail'; } }, critical: false,
    begin(m) { m.flags.arrived = false; },
    hint(m, k) { const nav = m.carrier.nav || { range: 1e9, closing: 0 }, stop = nav.closing * nav.closing / (2 * m.carrier.spec.mainAcc) + nav.closing * 24;
      if (nav.closing > 15 && stop > nav.range) return `<b class="warn">BRAKE</b> · ${k('2')} turn tail-first, then ${k('W')} burn`;
      if (nav.closing < 15 && nav.range > 3000) return `${k('1')} point at the target · ${k('W')} burn · or ${k('H')} let the helm fly`; } };
}
/** Go out in a small craft. */
export function launch(text, craft = 'interceptor', { skipIf = null } = {}) {
  return { text, warp: 1, critical: false, begin(m) { m.craftKind = craft; m.flags.canLaunch = craft; m.cfg.alarm = m.time; },
    tick(m) { if (m.playerCraft === 'fighter' && !m.flags.launching) return true; if (skipIf && skipIf(m)) return 'fail'; } };
}
/** Drive off (or destroy) a wave of raiders. `wave(m)` brings them in. */
export function clear(text, wave, { until = null } = {}) {
  return { text, warp: 1, begin(m) { this.w = wave(m) || m.raiders; },
    tick(m) { if (until && until(m)) { m.flags.raidersLeave = true; this.outlasted = true; }      // what they came for is out of reach: they give up
      if (this.w.every(r => !r.alive || r.gone || r.state === 'flee')) { m.flags.raidersLeave = false; return this.outlasted || this.w.every(r => r.beaten || (!r.alive && !r.gone)) ? true : 'fail'; } }, critical: false };
}
/** Hold the nose on each target, close in, until the instruments have read it. */
export function scan(text, targets, { range = 2500, secs = 5, cone = 0.14, by = 'craft' } = {}) {
  return { text, warp: 2,
    begin(m) { this.list = targets(m); for (const e of this.list) e.scan = 0; },
    left(m) { return this.list.filter(e => e.scan < secs); },
    aim(m) { return nearest(m.player, this.left(m)); },
    ref(m) { return this.aim(m); },
    shipGoal: by === 'ship' ? function (m) { const t = nearest(m.carrier, this.left(m)); return t ? { ...m.at(t, { along: -range * 0.6 }), face: sub(t.pos, m.carrier.pos) } : null; } : null,
    craftGoal(m, f) { const t = nearest(f, this.left(m)); return t ? { pos: t.pos, vel: t.vel, standoff: range * 0.5, face: t.pos, vmax: 600 } : null; },
    tick(m, dt) {
      const me = by === 'ship' ? m.carrier : m.player;
      for (const e of this.left(m)) {
        const rel = sub(e.pos, me.pos);
        if (len(rel) < range + e.spec.radius && noseError(me, rel) < cone) { e.scan += dt; if (e.scan >= secs) { m.world.emit('scan', { id: e.id, name: e.name }); if (e.onScan) e.onScan(m); } }
      }
      m.stats.scanned = this.list.length - this.left(m).length;
      return this.left(m).length === 0;
    },
    progress(m) { const t = this.aim(m); return t ? `READING ${Math.round(100 * t.scan / secs)}%` : ''; },
    hint(m, k) { return `Close to ${fmtKm(range)} and hold the sight on it · ${k('Tab')} next`; } };
}
/** With the tug: take hold of each item (meet it gently) and bring it to the ship's port bay, or to `to(m)` if given. */
export function grab(text, items, { capacity = 2, to = null, range = 260, toName = null } = {}) {
  const dest = m => { if (to) { const t = to(m); return { pos: t.pos, vel: t.vel, ent: t }; } const c = m.carrier; return { pos: add(c.pos, qRot(c.q, c.spec.hangarApproach)), vel: c.vel, ent: c }; };
  return { text, warp: 2,
    begin(m) { this.list = items(m); m.stats.recovered = m.stats.recovered || 0; },
    open(m) { return this.list.filter(e => e.alive && !e.delivered); },
    held(m) { return this.list.filter(e => e.alive && e.heldBy && !e.delivered); },
    aim(m) { const h = this.held(m), free = this.open(m).filter(e => !e.heldBy); return (h.length >= capacity || !free.length) ? dest(m).ent : nearest(m.player, free); },
    craftGoal(m, f) { const t = this.aim(m), d = dest(m);
      if (t === d.ent) return { pos: d.pos, vel: d.vel, vmax: 700, standoff: to ? range * 0.5 : 0 };
      return t ? { pos: t.pos, vel: t.vel, vmax: 600, standoff: t.spec.radius > 20 ? t.spec.radius * 0.6 : 0 } : null; },
    tick(m) {
      const f = m.fighter;
      if (f && f.alive && !f.kinematic && f.spec.grapple) {
        const G = f.spec.grapple, held = this.held(m);
        for (const e of this.open(m)) if (!e.heldBy && held.length < capacity && dist(e.pos, f.pos) < G.range + (e.spec.radius > 20 ? e.spec.radius : 0) && len(sub(e.vel, f.vel)) < G.speed) {
          e.heldBy = f; e.slot = held.length; e.kinematic = true; held.push(e); m.world.emit('grab', { id: e.id, name: e.name }); if (e.onGrab) e.onGrab(m); }
        const d = dest(m);
        if (held.length && dist(d.pos, f.pos) < range && len(sub(f.vel, d.vel)) < 60) for (const e of held) {
          e.delivered = true; e.heldBy = null; e.hidden = true; e.noHit = true; m.stats.recovered++; m.world.emit('deliver', { id: e.id, name: e.name }); if (e.onDeliver) e.onDeliver(m); }
      }
      for (const e of this.list) if (e.alive && !e.delivered && e.until && m.time > e.until) { e.alive = false; e.lostToTime = true; m.world.emit('destroyed', { id: e.id, kind: 'pod', name: e.name, pos: e.pos.slice(), quiet: true }); }
      return this.open(m).length === 0;
    },
    hint(m, k) { const h = this.held(m).length; return h >= capacity || (h && !this.open(m).some(e => !e.heldBy)) ? `Bring ${h > 1 ? 'them' : 'it'} to ${toName || 'the port side of ' + m.cfg.ship}, slower than 60 m/s` : `Meet it gently: inside 60 m, slower than 18 m/s, and the grapple takes hold`; } };
}
/** Bring the small craft to a port on something that may be turning, and hold there until the clamps close. */
export function dock(text, to, { port = [0, 0, 0], range = 45, speed = 8, secs = 2.5, deadline = null, onDone = null, label = 'CLAMPS' } = {}) {
  const where = m => { const t = to(m), off = qRot(t.q, port); return { pos: add(t.pos, off), vel: add(t.vel, cross(qRot(t.q, t.w || [0, 0, 0]), off)), t }; };
  return { text, warp: 1, aim: m => to(m), ref: m => to(m), where,
    begin() { this.held = 0; },
    craftGoal(m) { const p = where(m); return { pos: p.pos, vel: p.vel, vmax: 400, face: p.t.pos }; },
    tick(m, dt) { const f = m.player, p = where(m);
      if (m.playerCraft === 'fighter' && dist(p.pos, f.pos) < range && len(sub(f.vel, p.vel)) < speed) this.held += dt; else this.held = Math.max(0, this.held - dt * 2);
      m.portMark = p.pos;
      if (this.held >= secs) { m.portMark = null; m.world.emit('dock', { id: p.t.id }); if (onDone) onDone(m, true); return true; }
      if (deadline && m.time > deadline(m)) { m.portMark = null; if (onDone) onDone(m, false); return 'fail'; } },
    left(m) { return deadline ? Math.max(0, deadline(m) - m.time) : null; },
    progress(m) { return this.held > 0 ? `${label} ${Math.round(100 * this.held / secs)}%` : ''; },
    hint(m, k) { return `Fly to the round mark and stay with it: inside ${range} m, slower than ${speed} m/s`; } };
}
/** Shoot each of a list of things (practice drones, rubble). */
export function destroy(text, list) {
  return { text, warp: 1, begin(m) { this.list = list(m); },
    left() { return this.list.filter(e => e.alive); },
    aim(m) { return nearest(m.player, this.left()); }, ref(m) { return m.carrier; },
    craftGoal(m, f) { const t = nearest(f, this.left()); return t ? { pos: addScaled(t.pos, norm(sub(f.pos, t.pos)), 900), vel: t.vel, shoot: t } : null; },
    tick(m) { m.stats.shot = this.list.length - this.left().length; return this.left().length === 0; },
    hint(m, k) { return `Put the sight on the round mark · ${k('Space')} fire · ${k('Tab')} next target`; } };
}
/** Change the ship's orbit until `test(orbit, m)` holds. `face` is 'pro' or 'retro': which way the helm burns. */
export function orbit(text, test, { face = 'pro' } = {}) {
  return { text, warp: 8, begin(m) { m.adrift = true; }, tick(m) { return !!test(m.orbitOf(m.carrier), m); },
    shipHelm(m, dt) { const c = m.carrier, p = m.primaryState(), v = sub(c.vel, p.vel), dir = face === 'pro' ? v : scale(v, -1);
      capitalManual(c, blankInput(), noseError(c, dir) < 0.05 ? 1 : 0, dt, dir); },
    hint(m, k) { return face === 'pro' ? `${k('3')} face forward along the orbit · ${k('W')} burn until the far side rises` : `${k('2')} face backwards · ${k('W')} burn`; } };
}
/** Let time pass, or wait for something. */
export function wait(text, until, { warp = 8, silent = false, ...rest } = {}) {
  return { text, warp, silent, ...rest, tick(m) { return typeof until === 'number' ? m.time - this.t0 >= until : !!until(m, this); } };
}
/** Keep the ship within `range` of something that is under way, for `secs` seconds in all. */
export function escort(text, whom, { range = 6000, secs = 60, behind = 2500 } = {}) {
  return { text, warp: 4, begin() { this.kept = 0; }, aim: m => whom(m), ref: m => whom(m),
    shipGoal(m) { const t = whom(m); return { ...m.at(t, { along: -behind, across: 900 }), ref: t }; },
    tick(m, dt) { if (dist(whom(m).pos, m.carrier.pos) < range) this.kept += dt; m.stats.kept = this.kept; return this.kept >= secs; },
    progress(m) { return `IN STATION ${Math.round(100 * this.kept / secs)}%`; },
    hint(m, k) { return dist(whom(m).pos, m.carrier.pos) < range ? `Hold here beside her · ${k('H')} helm` : `Close to within ${fmtKm(range)} and match her speed · ${k('H')} helm`; } };
}
/** Fly home and land in the port bay. */
export function land(text) {
  return { text, warp: 4, begin(m) { m.flags.landed = false; if (m.playerCraft === 'fighter' && m.fighter && m.fighter.alive) m.phase = 'return'; else m.flags.landed = true; },
    end(m) { if (m.si < m.steps.length - 1) m.boardShip(); },
    tick(m) { if (m.playerCraft !== 'fighter') return true; return !!m.flags.landed; }, critical: false };
}
/** The captain decides. options: [{ key, label, reply: [[who, text]], set: {...}, then(m) }] */
export function choice(id, who, prompt, options) {
  return { text: 'Decide', silent: true, warp: 1,
    begin(m) { m.pendingChoice = { id, who, prompt, options, step: this }; m.world.emit('choice', { id }); },
    tick() { return !!this.chosen; } };
}
/** A step that is only decided when its turn comes (it depends on a choice made earlier). */
export function later(fn) { return { text: '', silent: true, lazy: fn, tick() {} }; }
/** Something for the crew to say or do between steps. */
export function beat(fn) { return { text: '', silent: true, tick(m) { fn(m); return true; } }; }
/** Rubble crossing the ship's path for `secs` seconds. Shoot it or let the hull take it. */
export function storm(text, { secs = 60, every = 2.2, speed = 420, from = [0.2, 0.25, 1], spread = 900, size = [0.8, 2.2] } = {}) {
  return { text, warp: 1, begin() { this.next = 0; },
    aim(m) { return nearest(m.player, m.hazards.filter(h => h.alive)); },
    craftGoal(m, f) { const live = m.hazards.filter(h => h.alive && dist(h.pos, m.carrier.pos) < 9000);
      const t = live.sort((a, b) => dist(a.pos, m.carrier.pos) - dist(b.pos, m.carrier.pos))[0];
      return { pos: m.at(m.carrier, { along: 700, up: 150 }).pos, vel: m.carrier.vel, shoot: t || null, face: t ? t.pos : null }; },
    tick(m, dt) {
      const el = m.time - this.t0;
      if (el < secs - 12 && el >= this.next) {
        this.next = el + every * (0.6 + m.rng() * 0.8);
        const f = m.frame(m.carrier), dir = norm(add(add(scale(f.along, from[2]), scale(f.up, from[1] * (m.rng() - 0.3))), scale(f.across, from[0] * (m.rng() - 0.5) * 2)));
        const aim = add(m.carrier.pos, add(scale(f.across, (m.rng() - 0.5) * spread), scale(f.up, (m.rng() - 0.5) * spread * 0.6)));
        const k = size[0] + m.rng() * (size[1] - size[0]);
        m.spawn('debris', { name: 'Debris', team: 'hazard', size: k, hull: 10 * k, dmg: 160 * k, w: [m.rng() - 0.5, m.rng() - 0.5, m.rng() - 0.5],
          pos: addScaled(aim, dir, 11000), vel: addScaled(m.carrier.vel, dir, -speed * (0.8 + m.rng() * 0.4)) });
      }
      return el >= secs;
    },
    hint(m, k) { return m.playerCraft === 'fighter' ? `Shoot what is coming for the ship · ${k('T')} next piece` : ''; } };
}
