// Mission "First Lift" (14 March 2095): bring the carrier to the lift terminal, launch an interceptor, drive two
// raiders off three GEM lifters, see the lifters dock, and land back in the hangar. Rules only; no drawing.
// Every name, person and number is a placeholder invented for the game (docs/PLACEHOLDERS.md).
import { add, sub, scale, addScaled, len, norm, dot, cross, clamp, dist, qRot, qLook, rotateAbout, slerpDir, anyPerp, FWD, deg } from '../physics/vec.js';
import { R_EARTH, GM_EARTH, siteDir, poleDir } from '../physics/earth.js';
import { dateToT } from '../physics/solar.js';
import { World, makeEntity, orbitFrame, DT } from './world.js';
import { SPECS } from './specs.js';
import { turnToward, ratesToFace, noseError, stickRates, closingVelocity, smallCraftDrive, smallCraftManual, leadPoint, tryFire, helmGoTo, capitalManual } from './pilot.js';

export const FIRST_LIFT = {
  id: 'first-lift',
  title: 'First Lift',
  liftoffDate: '2095-03-14T10:52:00',    // the lifters leave the ground (TDB); the player takes over PREROLL later
  site: { name: 'Lift Site 7, Hatteras Ice Shelf', lat: 35.2, lon: -75.5 },
  stationAlt: 420e3, heading: 49.5,      // orbit over the site, heading north-east (degrees east of north)
  carrierBehind: 30e3, holdBehind: 3000,
  preroll: 270,                          // seconds between lift-off and the start of play
  climb: 750,                            // seconds from lift-off to docking
  blend: 430,                            // seconds a lifter takes to swing from its pad on to the climb under the terminal
  alarm: 170,                            // mission seconds when the raiders are picked up
  ship: 'HRV Windward', station: 'Terminal Seven', fighters: ['Kite One', 'Kite Two', 'Kite Three'],
  lifters: ['Heron', 'Ibis', 'Egret'],
  people: { xo: 'Cmdr. Okafor', tactical: 'Lt. Reyes', deck: 'Chief Lindqvist', terminal: 'Terminal Seven', raider: 'Unknown ship' },
};

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const smoother = x => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };

export class FirstLift {
  constructor({ seed = 7 } = {}) {
    const C = this.cfg = FIRST_LIFT;
    this.rng = mulberry(seed);
    const w = this.world = new World(C.liftoffDate);
    this.liftoffT = w.t;
    // --- the terminal: over the site at lift-off, on a circular orbit heading north-east
    const u = siteDir(C.site.lat, C.site.lon, w.t), pole = poleDir();
    const east = norm(cross(pole, u)), north = cross(u, east);
    const head = norm(add(scale(east, Math.sin(C.heading * deg)), scale(north, Math.cos(C.heading * deg))));
    const r = R_EARTH + C.stationAlt, vc = Math.sqrt(GM_EARTH / r);
    this.orbitNormal = norm(cross(u, head));
    this.station = w.add(makeEntity(SPECS.station, { name: C.station, pos: scale(u, r), vel: scale(head, vc), noHit: true, spin: 0 }));
    // --- your ship, the same orbit, behind the terminal
    const back = -C.carrierBehind / r;
    this.carrier = w.add(makeEntity(SPECS.carrier, { name: C.ship,
      pos: rotateAbout(this.station.pos, this.orbitNormal, back), vel: rotateAbout(this.station.vel, this.orbitNormal, back), noHit: true }));
    this.carrier.q = qLook(this.carrier.vel, this.carrier.pos);
    this.carrier.ctl = { throttle: 0, helm: false, order: 'manual' };
    // --- three lifters, on their pads
    this.lifters = C.lifters.map((name, i) => w.add(makeEntity(SPECS.lifter, { name: 'Lifter ' + name, short: name,
      kinematic: true, slot: i, docked: false, people: SPECS.lifter.seats })));
    this.raiders = [];
    this.fighter = null;
    this.fightersLeft = C.fighters.length;
    this.fightersLost = 0;
    this.playerCraft = 'carrier';
    this.input = blankInput();
    this.time = -C.preroll;
    this.phase = 'approach';
    this.flags = {};
    this.comms = [];
    this.arrived = false;
    this.drivenOff = 0;
    this.result = null;
    this.selected = null;          // id of the craft the player has picked as target
    this._placeLifters(0);
    // run the world from lift-off to the moment the player takes over
    const steps = Math.round(C.preroll / DT);
    for (let k = 0; k < steps; k++) this._tick(DT, true);
    this.time = 0;
    this.carrier.q = qLook(this.carrier.vel, this.carrier.pos);
    w.events.length = 0;
    this._script(0);
  }

  // ---------------------------------------------------------------------------------------- facts for the display
  get tau() { return this.cfg.climb - this.cfg.preroll - this.time; }       // seconds until the lifters dock
  get player() { return this.playerCraft === 'fighter' && this.fighter ? this.fighter : this.carrier; }
  holdPoint() {
    const f = orbitFrame(this.station.pos, this.station.vel);
    return addScaled(this.station.pos, f.along, -this.cfg.holdBehind);
  }
  flyingLifters() { return this.lifters.filter(l => l.alive && !l.docked); }
  activeRaiders() { return this.raiders.filter(r => r.alive && r.state !== 'flee' && !r.gone); }
  peopleSafe() { return this.lifters.filter(l => l.alive && l.docked).reduce((n, l) => n + l.people, 0); }
  peopleAtRisk() { return this.lifters.filter(l => l.alive).reduce((n, l) => n + l.people, 0); }
  /** What the small craft's flight assist holds speed against: the convoy when near it, otherwise your ship. */
  refFor(e) {
    const fl = this.flyingLifters();
    if (fl.length && dist(fl[0].pos, e.pos) < 25e3) return fl[0];
    return this.carrier;
  }
  /** The craft the player's target marker is on, or the natural one for this step. */
  target() {
    const sel = this.selected && this.world.byId(this.selected);
    if (sel && sel.alive && !sel.gone && !sel.hidden) return sel;
    if (this.playerCraft === 'carrier') return this.station;
    const act = this.activeRaiders();
    if (act.length) return nearest(this.fighter || this.carrier, act);
    if (this.phase === 'return' || this.phase === 'landing') return this.carrier;
    const fl = this.flyingLifters();
    return fl[0] || this.carrier;
  }
  cycleTarget(hostileOnly = false) {
    const me = this.player;
    let list = this.world.entities.filter(e => e.alive && !e.hidden && !e.gone && e !== me && (!hostileOnly || e.team === 'raider'));
    if (!list.length) return;
    list.sort((a, b) => dist(a.pos, me.pos) - dist(b.pos, me.pos));
    const i = list.findIndex(e => e.id === this.selected);
    this.selected = list[(i + 1) % list.length].id;
  }
  objectives() {
    const f = this.flags, o = [];
    o.push({ text: `Bring ${this.cfg.ship} to ${this.cfg.station}`, done: this.arrived, active: !this.arrived && this.playerCraft === 'carrier' });
    if (f.alarm) o.push({ text: 'Launch in an interceptor (L)', done: !!f.launched, active: !f.launched });
    if (f.alarm) o.push({ text: 'Drive off both raiders', done: !!f.raidOver, active: !!f.launched && !f.raidOver, failed: f.raidOver && this.drivenOff < 2 });
    if (f.alarm) o.push({ text: 'See the lifters dock', done: !!f.docked, active: !!f.raidOver && !f.docked });
    if (f.docked && f.launched) o.push({ text: `Land aboard ${this.cfg.ship}`, done: this.phase === 'done', active: this.phase === 'return' || this.phase === 'landing' });
    return o;
  }
  /** How fast the player may run the clock right now. */
  maxWarp() {
    if (this.phase === 'done' || this.phase === 'landing' || this.flags.launching) return 1;
    if (this.playerCraft === 'carrier') return this.activeRaiders().length && this.flags.alarm ? 2 : 8;
    return this.activeRaiders().length ? 1 : 4;
  }
  say(who, text, kind = 'crew') { const m = { who, text, kind, t: this.time }; this.comms.push(m); this.world.emit('comm', m); }

  // ---------------------------------------------------------------------------------------- player actions
  canLaunch() { return this.playerCraft === 'carrier' && this.flags.alarm && this.fightersLeft > 0 && !this.flags.launching && this.phase !== 'done'; }
  launch() {
    if (!this.canLaunch()) return false;
    const C = this.cfg, c = this.carrier, n = C.fighters.length - this.fightersLeft;
    this.fightersLeft--;
    const f = this.fighter = this.world.add(makeEntity(SPECS.interceptor, { name: C.fighters[n], kinematic: true }));
    f.ctl = { setSpeed: 0, assist: true, helm: this.carrier.ctl.helmWanted || false, refId: this.carrier.id };
    this.flags.launching = { t: 0 };
    this.flags.launched = true;
    this.playerCraft = 'fighter';
    c.ctl.helm = true;                       // the crew keeps the ship while you are out
    this.selected = null;
    this._ride(f, 0);
    this.world.emit('launch', { id: f.id });
    this.say(C.people.deck, `${f.name}, the bay is yours. Rail is hot.`);
    return true;
  }
  toggleHelm() { const c = this.player.ctl; c.helm = !c.helm; this.carrier.ctl.helmWanted = c.helm; return c.helm; }
  toggleAssist() { if (this.fighter) { this.fighter.ctl.assist = !this.fighter.ctl.assist; return this.fighter.ctl.assist; } return true; }
  order(o) { if (this.playerCraft === 'carrier') { this.carrier.ctl.order = o; this.carrier.ctl.helm = false; } }

  // ---------------------------------------------------------------------------------------- one step of the mission
  step(dt = DT) { this._tick(dt, false); }

  _tick(dt, preroll) {
    const w = this.world;
    this.time += dt;
    if (!preroll) {
      this._script(dt);
      this._flyCarrier(dt);
      this._flyFighter(dt);
      for (const r of this.raiders) this._flyRaider(r, dt);
    } else { this.carrier.acc = [0, 0, 0]; }
    for (const e of w.entities) if (e.gunCool > 0) e.gunCool -= dt;
    w.step(dt, () => {
      this._placeStation(dt);
      this._placeLifters(dt);
      if (this.flags.launching) this._ride(this.fighter, dt);
      if (this.phase === 'landing' || (this.phase === 'done' && this.landing)) this._land(dt);
    });
    if (!preroll) this._watch(dt);
  }

  _placeStation(dt) {
    const s = this.station, f = orbitFrame(s.pos, s.vel);
    s.q = qLook(f.along, f.up);              // the spindle keeps pointing at the Earth
    s.spin += dt * 0.105;                    // the wheel turns once a minute
  }

  /** Where lifter i is: on its pad, then swinging up under the terminal, then the slow climb to its docking arm. */
  _lifterPoint(i, tau) {
    const C = this.cfg, s = this.station, f = orbitFrame(s.pos, s.vel);
    const aL = 2 * C.stationAlt / (C.climb * C.climb);
    const ang = (90 + 120 * i) * deg, spread = 140 * (1 + Math.min(Math.max(tau, 0), 200) / 200 * 7);
    const off = add(scale(f.along, Math.cos(ang) * spread), scale(f.across, Math.sin(ang) * spread));
    const below = 330 + (tau > 0 ? 0.5 * aL * tau * tau : 0) * (C.stationAlt - 330) / C.stationAlt;
    const N = add(addScaled(s.pos, f.up, -below), off);
    if (tau <= 0) return { pos: N, up: f.up, along: f.along };
    const sBlend = smoother((C.climb - tau) / C.blend);
    if (sBlend >= 1) return { pos: N, up: f.up, along: f.along };
    const g = siteDir(C.site.lat, C.site.lon, this.world.t);
    const gOff = norm(addScaled(scale(g, R_EARTH), off, 1));
    const dir = slerpDir(gOff, norm(N), sBlend);
    return { pos: scale(dir, Math.max(R_EARTH + 40, len(N))), up: dir, along: f.along };
  }

  _placeLifters(dt) {
    const tau = this.tau;
    for (const l of this.lifters) {
      if (!l.alive) continue;
      const p = this._lifterPoint(l.slot, tau);
      if (dt > 0) l.vel = scale(sub(p.pos, l.pos), 1 / dt);
      else l.vel = this.station.vel.slice();
      l.pos = p.pos;
      l.q = qLook(p.along, p.up);
      if (tau <= 0 && !l.docked) { l.docked = true; l.noHit = true; this.world.emit('dock', { id: l.id }); }
    }
  }

  // ---------------------------------------------------------------------------------------- the story beats
  _script(dt) {
    const C = this.cfg, P = C.people, f = this.flags, t = this.time;
    const once = (key, at, fn) => { if (!f[key] && t >= at) { f[key] = true; fn(); } };
    once('s1', 0.5, () => this.say(P.xo, `Captain on the bridge. ${C.station} is thirty kilometres ahead on our orbit. Three lifters are off the ice at Hatteras with two thousand four hundred people.`));
    once('s2', 9, () => this.say(P.xo, 'Take us in. Point at the terminal and burn, then flip and brake. Or give the word and the helm will fly it.'));
    once('s3', 55, () => this.say(P.terminal, `${C.ship}, ${C.station}. Arms are open and we are counting lifters. Good to have a carrier up here.`, 'radio'));
    once('alarm', C.alarm, () => {
      this._spawnRaiders();
      this.world.emit('alarm');
      this.say(P.tactical, 'Contacts! Two drives climbing out of the south, no transponders. Scrap hulls. They are going for the lifters.', 'alert');
    });
    once('s4', C.alarm + 7, () => { if (!f.launched) this.say(P.xo, `Flight deck is ready, Captain. ${C.fighters[0]} is yours. The helm will keep the ship.`); });
    if (f.alarm && !f.raidOver && (this.activeRaiders().length === 0 || this.tau <= 0)) {
      f.raidOver = true;
      if (this.flyingLifters().length || this.peopleSafe()) {
        if (this.drivenOff >= 2) this.say(P.tactical, 'Both contacts are running for the dark. The convoy is clear.');
        if (this.playerCraft === 'fighter' && this.tau > 0) this.say(P.xo, 'Stay with the lifters until they are on the arms, Captain.');
      }
    }
    if (!f.docked && this.tau <= 0) {
      f.docked = true;
      const n = this.lifters.filter(l => l.alive).length, safe = n * 800;
      if (n === 3) this.say(P.terminal, `Heron, Ibis, Egret: hard dock. ${fmt(safe)} people aboard. Thank you, ${C.ship}.`, 'radio');
      else if (n > 0) this.say(P.terminal, `Hard dock. ${fmt(safe)} people aboard. We should have had ${fmt(2400)}.`, 'radio');
      else this.say(P.terminal, 'No lifters on the arms. Nobody came up.', 'radio');
      f.dockedAt = t;
    }
    if (f.docked && this.phase !== 'done' && this.phase !== 'landing') {
      if (this.playerCraft === 'fighter' && this.fighter && this.fighter.alive) {
        if (this.phase !== 'return') { this.phase = 'return'; this.selected = null; this.say(P.xo, 'Bring her home, Captain. The port bay is lit.'); }
      } else if (t > f.dockedAt + 6 && !this.flags.respawn) this._finish();
    }
    if (f.alarm && !f.allLost && this.lifters.every(l => !l.alive)) {
      f.allLost = true; f.allLostAt = t;
      this.say(P.terminal, 'All three lifters are gone. Two thousand four hundred people.', 'radio');
    }
    if (f.allLost && !f.docked && t > f.allLostAt + 5) { f.docked = true; f.dockedAt = t; f.raidOver = true; }
    // a lost interceptor: the next one comes up the rail
    if (f.respawn && t >= f.respawn) {
      f.respawn = null;
      if (this.fightersLeft > 0 && !f.docked) { this.flags.alarm = true; this.launch(); }
      else if (!f.docked) this.say(P.xo, 'No interceptors left on the deck, Captain. We watch from here.');
    }
  }

  _spawnRaiders() {
    const lead = this.flyingLifters()[0] || this.station, f = orbitFrame(this.station.pos, this.station.vel);
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      const dir = norm(add(add(scale(f.along, -0.75), scale(f.up, -0.5)), scale(f.across, 0.35 * side)));
      const r = this.world.add(makeEntity(SPECS.raider, { name: i ? 'Raider Two' : 'Raider One', team: 'raider',
        pos: addScaled(lead.pos, dir, 26e3 + i * 1500), vel: lead.vel.slice(), state: 'approach', prey: i ? 2 : 0,
        stateT: 0, jinkPhase: i * 2.1, noKill: true }));
      r.q = qLook(scale(dir, -1), f.up);
      this.raiders.push(r);
    }
  }

  // ---------------------------------------------------------------------------------------- your ship
  _flyCarrier(dt) {
    const c = this.carrier, ctl = c.ctl, hold = this.holdPoint(), sv = this.station.vel;
    const mine = this.playerCraft === 'carrier';
    const rel = sub(hold, c.pos), range = len(rel), relV = sub(c.vel, sv);
    if (!this.arrived && range < 1500 && len(relV) < 4) {
      this.arrived = true; ctl.helm = true;
      if (mine) this.say(this.cfg.people.xo, `On station at ${this.cfg.station}. Helm is holding us three kilometres off the wheel.`);
    }
    if (ctl.helm || !mine) { c.nav = helmGoTo(c, hold, sv, dt, this.station.vel); ctl.throttle = c.throttle; return; }
    const inp = this.input;
    if (inp.pitch || inp.yaw || inp.roll) ctl.order = 'manual';
    ctl.throttle = clamp(ctl.throttle + inp.thrust * 0.6 * dt, 0, 1);
    if (inp.cut) ctl.throttle = 0;
    if (inp.full) ctl.throttle = 1;
    let face = null;
    if (ctl.order === 'target') face = sub(this.target().pos, c.pos);
    else if (ctl.order === 'retro') { const tv = sub(c.vel, this.target().vel); if (len(tv) > 0.5) face = scale(tv, -1); }
    else if (ctl.order === 'pro') { const tv = sub(c.vel, this.target().vel); if (len(tv) > 0.5) face = tv; }
    capitalManual(c, inp, ctl.throttle, dt, face);
    c.nav = { range, closing: dot(relV, norm(rel)), burning: ctl.throttle > 0.05 };
  }

  // ---------------------------------------------------------------------------------------- the interceptor
  _flyFighter(dt) {
    const f = this.fighter;
    if (!f || !f.alive || f.kinematic) return;
    const ctl = f.ctl, S = f.spec, inp = this.input, t = this.time;
    if (f.hull < S.hull && t - f.lastHit > S.regenDelay) f.hull = Math.min(S.hull, f.hull + S.regen * dt);
    // landing gate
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
      const want = add(ref.vel, qRot(f.q, [inp.strafeX * S.lateralSpeed, inp.strafeY * S.lateralSpeed, -ctl.setSpeed]));
      smallCraftDrive(f, want);
    } else {
      smallCraftManual(f, inp.thrust, inp.strafeX, inp.strafeY);
      ctl.setSpeed = clamp(dot(sub(f.vel, ref.vel), qRot(f.q, FWD)), -150, S.maxSetSpeed);
    }
    if (inp.fire) tryFire(this.world, f, dt, this.rng);
  }

  /** Helm assist for the interceptor: the same craft and the same limits, flown by the crew's flight computer. */
  _fighterHelm(f, dt) {
    const S = f.spec, act = this.activeRaiders();
    let want, face, fire = false;
    const sel = this.selected && this.world.byId(this.selected);
    const tgt = (sel && sel.team === 'raider' && act.includes(sel)) ? sel : (act.length ? nearest(f, act) : null);
    if (tgt && this.phase !== 'return') {
      const rel = sub(tgt.pos, f.pos), range = len(rel);
      if (range > 2600) {
        want = add(tgt.vel, closingVelocity(rel, 1150, 40, 700));
        const need = sub(want, f.vel);
        face = len(need) > 30 ? need : rel;
      } else {
        const aim = sub(leadPoint(f, tgt, S.gun.speed), f.pos);
        want = add(tgt.vel, closingVelocity(rel, 240, 30, 420));
        face = aim;
        fire = range < 1600 && noseError(f, aim) < 0.004 + 0.3 * tgt.spec.radius / range;
      }
    } else if (this.phase === 'return') {
      const gate = add(this.carrier.pos, qRot(this.carrier.q, this.carrier.spec.hangarApproach));
      const rel = sub(gate, f.pos);
      want = add(this.carrier.vel, closingVelocity(rel, 1150, 40));
      const need = sub(want, f.vel);
      face = len(need) > 30 ? need : (len(rel) > 60 ? rel : sub(this.carrier.pos, f.pos));
    } else {
      // nothing to chase: keep station a little way off the convoy (or the ship)
      const fl = this.flyingLifters(), lead = fl[0] || this.carrier;
      const f0 = orbitFrame(this.station.pos, this.station.vel);
      const post = addScaled(lead.pos, f0.across, 900), rel = sub(post, f.pos);
      want = add(lead.vel, closingVelocity(rel, 1150, 40));
      const need = sub(want, f.vel);
      face = len(need) > 30 ? need : sub(lead.pos, f.pos);
    }
    smallCraftDrive(f, want);
    turnToward(f, ratesToFace(f, face, 5), dt);
    f.ctl.setSpeed = clamp(dot(sub(f.vel, this.refFor(f).vel), qRot(f.q, FWD)), -150, S.maxSetSpeed);
    if (fire) tryFire(this.world, f, dt, this.rng);
  }

  /** The first seconds out of the hangar: the launch rail carries the craft out of the port bay. */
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
      f.kinematic = false; this.flags.launching = null;
      f.vel = add(c.vel, qRot(c.q, [-40, 0, 0]));
      f.ctl.refId = c.id; f.ctl.setSpeed = 40;
      this.say(this.cfg.people.deck, `${f.name}, you are clear of the bay. Good hunting.`);
    }
  }

  _startLanding() {
    const f = this.fighter, c = this.carrier;
    this.phase = 'landing';
    f.kinematic = true;
    this.landing = { t: 0, from: qRot([-c.q[0], -c.q[1], -c.q[2], c.q[3]], sub(f.pos, c.pos)) };
    this.say(this.cfg.people.deck, `${f.name}, we have you. Hands off, the rail will bring you in.`);
  }
  _land(dt) {
    const f = this.fighter, c = this.carrier, L = this.landing, T = 5;
    L.t += dt;
    const u = clamp(L.t / T, 0, 1), x = u * u * (3 - 2 * u);
    const m = c.spec.hangarMouth, to = [m[0] + 8, m[1], m[2]];
    const p = [L.from[0] + (to[0] - L.from[0]) * x, L.from[1] + (to[1] - L.from[1]) * x, L.from[2] + (to[2] - L.from[2]) * x];
    f.pos = add(c.pos, qRot(c.q, p));
    f.vel = c.vel.slice();
    f.q = qLook(qRot(c.q, [1, 0, 0]), qRot(c.q, [0, 1, 0]));
    f.w = [0, 0, 0]; f.acc = [0, 0, 0]; f.throttle = 0;
    if (u >= 1 && this.phase !== 'done') {
      this.say(this.cfg.people.deck, `${f.name} is on the deck. Welcome back, Captain.`);
      this.world.emit('landed');
      this._finish();
    }
  }

  // ---------------------------------------------------------------------------------------- the raiders
  _flyRaider(r, dt) {
    if (!r.alive || r.gone) return;
    const S = r.spec, t = this.time, P = this.cfg.people;
    const fl = this.flyingLifters();
    const f0 = orbitFrame(this.station.pos, this.station.vel);
    r.stateT += dt;
    // beaten, or the terminal's guns are in reach: break off
    if (r.state !== 'flee' && (r.hull <= S.hull * S.breakOffAt || this.tau < 16 || !fl.length)) {
      const beaten = r.hull <= S.hull * S.breakOffAt;
      r.state = 'flee'; r.stateT = 0; r.noHit = true;
      r.fleeDir = norm(add(add(scale(f0.along, -0.6), scale(f0.up, -0.6)), scale(f0.across, r.prey ? 0.5 : -0.5)));
      if (beaten) {
        this.drivenOff++;
        this.world.emit('breakoff', { id: r.id });
        if (this.drivenOff === 1) this.say(P.raider, 'Drive is hit. Breaking off. You cannot carry everyone, Captain. Remember us.', 'raider');
        else this.say(P.raider, 'Enough. Enough! We are leaving.', 'raider');
      }
    }
    if (r.state === 'flee') {
      const ref = fl[0] || this.station;
      smallCraftDrive(r, addScaled(ref.vel, r.fleeDir, 700), 0.8);
      turnToward(r, ratesToFace(r, r.fleeDir), dt);
      if (r.stateT > 20) { r.gone = true; r.hidden = true; r.alive = false; }
      return;
    }
    let prey = this.lifters[r.prey];
    if (!prey.alive || prey.docked) { prey = nearest(r, fl); r.prey = prey.slot; }
    const pl = this.fighter && this.fighter.alive && !this.fighter.kinematic ? this.fighter : null;
    // turn on the interceptor now and then when it is hurting them
    if (pl && r.state !== 'duel' && r.state !== 'approach' && t - r.lastHit < 0.3 && dist(pl.pos, r.pos) < 1600 && this.rng() < 0.03) {
      r.state = 'duel'; r.stateT = 0;
    }
    let want, face, fire = false;
    const rel = sub(prey.pos, r.pos), range = len(rel);
    if (r.state === 'approach') {
      want = add(prey.vel, closingVelocity(rel, 520, 18, 1200));
      face = rel;
      if (range < 1500) {
        r.state = 'attack'; r.stateT = 0;
        if (!this.flags.hail) { this.flags.hail = true; this.say(P.raider, 'Lifter convoy, cut your drives. There are four thousand of us on the ice and nobody sent a ship for us.', 'raider'); }
      }
    } else if (r.state === 'attack') {
      const aim = sub(leadPoint(r, prey, S.gun.speed), r.pos);
      want = add(prey.vel, scale(norm(rel), 105));
      face = aim;
      fire = range < 1500 && noseError(r, aim) < 0.05;
      if (range < 330 || r.stateT > 16) {
        r.state = 'break'; r.stateT = 0;
        const perp = anyPerp(norm(rel)), ang = this.rng() * 6.283;
        r.breakOff = scale(norm(add(scale(norm(rel), 0.6), rotateAbout(perp, norm(rel), ang))), 1500);
      }
    } else if (r.state === 'break') {
      const rel2 = sub(add(prey.pos, r.breakOff), r.pos);
      want = add(prey.vel, closingVelocity(rel2, 210, 16));
      face = len(rel2) > 300 ? rel2 : rel;
      if (len(rel2) < 300 || r.stateT > 11) { r.state = 'attack'; r.stateT = 0; }
    } else { // duel
      if (!pl || r.stateT > 7) { r.state = 'attack'; r.stateT = 0; return; }
      const prel = sub(pl.pos, r.pos), aim = sub(leadPoint(r, pl, S.gun.speed), r.pos);
      want = add(pl.vel, closingVelocity(prel, 150, 14, 500));
      face = aim;
      fire = len(prel) < 1300 && noseError(r, aim) < 0.06;
    }
    // jink when under fire
    if (t - r.lastHit < 1.6) {
      const p = anyPerp(norm(rel)), q = cross(norm(rel), p), a = t * 2.2 + r.jinkPhase;
      want = add(want, add(scale(p, Math.cos(a) * 80), scale(q, Math.sin(a * 1.3) * 80)));
    }
    smallCraftDrive(r, want, 0.8);
    turnToward(r, ratesToFace(r, face), dt);
    if (fire) tryFire(this.world, r, dt, this.rng);
  }

  // ---------------------------------------------------------------------------------------- watching for events
  _watch(dt) {
    const P = this.cfg.people, f = this.flags;
    for (const ev of this.world.events) {
      if (ev.seen) continue;
      ev.seen = true;
      if (ev.type === 'hit' && ev.kind === 'lifter' && !f.firstHit) {
        f.firstHit = true;
        const l = this.world.byId(ev.id);
        this.say(l.name, `${l.short} is taking fire! Drive ring is losing integrity!`, 'radio');
      }
      if (ev.type === 'hit' && ev.kind === 'lifter') {
        const l = this.world.byId(ev.id);
        if (l && l.alive && !l.warned && l.hull < l.spec.hull * 0.35) { l.warned = true; this.say(l.name, `${l.short} cannot take much more of this!`, 'radio'); }
      }
      if (ev.type === 'destroyed' && ev.kind === 'lifter') {
        const left = this.lifters.filter(l => l.alive).length;
        if (left) this.say(P.terminal, `We have lost ${ev.name.replace('Lifter ', '')}. Eight hundred people.`, 'radio');
      }
      if (ev.type === 'destroyed' && ev.kind === 'interceptor') {
        this.fightersLost++;
        this.playerCraft = 'carrier';
        this.selected = null;
        if (this.fightersLeft > 0 && !f.docked) {
          this.say(P.xo, `${ev.name} is gone! Your pod is aboard, Captain. ${this.cfg.fighters[this.cfg.fighters.length - this.fightersLeft]} is on the rail.`, 'alert');
          f.respawn = this.time + 5;
        } else {
          this.say(P.xo, `${ev.name} is gone. Your pod is aboard, Captain.`, 'alert');
          if (this.phase === 'return') this.phase = 'fight';
        }
      }
    }
    if (this.playerCraft === 'fighter' && this.phase === 'approach') this.phase = 'fight';
  }

  _finish() {
    if (this.phase === 'done') return;
    this.phase = 'done';
    const saved = this.peopleSafe(), lost = this.lifters.filter(l => !l.alive).length;
    const grade = saved === 2400 && this.drivenOff === 2 && !this.fightersLost ? 'Flawless'
      : saved === 2400 ? 'All aboard' : saved >= 1600 ? 'Costly' : saved > 0 ? 'Grim' : 'Lost';
    this.result = { saved, of: 2400, liftersLost: lost, drivenOff: this.drivenOff, fightersLost: this.fightersLost,
      landed: !!(this.fighter && this.fighter.alive && this.landing), time: this.time, grade, success: saved > 0 };
    this.world.emit('finished', this.result);
  }
}

export function blankInput() {
  return { pitch: 0, yaw: 0, roll: 0, thrust: 0, strafeX: 0, strafeY: 0, fire: false, cut: false, full: false };
}
function nearest(me, list) {
  let best = null, bd = Infinity;
  for (const e of list) { const d = dist(e.pos, me.pos); if (d < bd) { bd = d; best = e; } }
  return best;
}
const fmt = n => n.toLocaleString('en-US');
