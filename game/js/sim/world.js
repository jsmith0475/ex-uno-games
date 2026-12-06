// The simulated world: the real Sun, Earth and Moon carried by the n-body integrator, and every craft moved under
// their gravity plus its own drive. No drawing here; this runs the same in a browser and in Node.
import { addScaled, add, sub, scale, len, dot, norm, qRot, qIntegrate, qIdent, clamp } from '../physics/vec.js';
import { systemAt, relPos, I_MOON, I_SUN } from '../physics/solar.js';
import { gravityAt, R_EARTH } from '../physics/earth.js';

export const DT = 1 / 60;

let nextId = 1;
export function makeEntity(spec, props = {}) {
  return {
    id: nextId++, kind: spec.kind, spec, name: spec.kind, team: 'remnant',
    pos: [0, 0, 0], vel: [0, 0, 0], q: qIdent(), w: [0, 0, 0],
    acc: [0, 0, 0],            // drive acceleration this step, world frame, m/s^2
    throttle: 0,               // 0..1, how hard the main drive is working (for the picture and the sound)
    hull: spec.hull, alive: true, kinematic: false, hidden: false,
    lastHit: -1e9, gunCool: 0, ...props,
  };
}

export class World {
  /** @param {string|number} date mission start, 'YYYY-MM-DDTHH:MM:SS' (TDB) or game seconds */
  constructor(date) {
    this.nb = systemAt(date, 300);
    this.t0 = this.nb.t;
    this.t = this.nb.t;
    this.entities = [];
    this.shots = [];
    this.events = [];          // drained by whoever draws and plays sound
    this._bodies();
  }

  get time() { return this.t - this.t0; }

  _bodies() {
    this.moon = relPos(this.nb, I_MOON);
    this.sun = relPos(this.nb, I_SUN);
  }

  add(e) { this.entities.push(e); return e; }
  emit(type, data = {}) { this.events.push({ type, t: this.time, ...data }); }
  gravity(pos) { return gravityAt(pos, this.moon, this.sun); }

  /** Fire one shot from `e` along `dir` (world, unit). */
  fire(e, dir, gun, muzzle = e.pos) {
    this.shots.push({ pos: muzzle.slice(), vel: addScaled(e.vel, dir, gun.speed), life: gun.life, team: e.team,
      gun, from: e.id, kind: e.kind });
    this.emit('shot', { kind: e.kind, id: e.id });
  }

  /**
   * One fixed step. Controls must already have set each entity's `acc` and `w`. `place` (optional) is called after
   * the free craft have moved and before shots are checked: it puts craft that follow a set path where they belong.
   */
  step(dt = DT, place = null) {
    // the Solar System
    this.nb.step(dt);
    this.t = this.nb.t;
    this._bodies();
    // craft: velocity Verlet with the drive held over the step
    for (const e of this.entities) {
      if (!e.alive || e.kinematic) continue;
      const g0 = this.gravity(e.pos);
      const vh = [e.vel[0] + (g0[0] + e.acc[0]) * dt / 2, e.vel[1] + (g0[1] + e.acc[1]) * dt / 2, e.vel[2] + (g0[2] + e.acc[2]) * dt / 2];
      e.pos = addScaled(e.pos, vh, dt);
      const g1 = this.gravity(e.pos);
      e.vel = [vh[0] + (g1[0] + e.acc[0]) * dt / 2, vh[1] + (g1[1] + e.acc[1]) * dt / 2, vh[2] + (g1[2] + e.acc[2]) * dt / 2];
      e.q = qIntegrate(e.q, e.w, dt);
    }
    if (place) place(dt);
    this._shots(dt);
  }

  _shots(dt) {
    const keep = [];
    for (const s of this.shots) {
      const g = this.gravity(s.pos);
      s.vel = addScaled(s.vel, g, dt);
      const prev = s.pos;
      s.pos = addScaled(s.pos, s.vel, dt);
      s.life -= dt;
      let hit = null;
      for (const e of this.entities) {
        if (!e.alive || e.hidden || e.team === s.team || e.id === s.from || e.noHit) continue;
        // closest approach of the shot to the craft during this step, in the craft's frame
        const rel = sub(prev, sub(e.pos, scale(e.vel, dt)));     // shot start relative to craft start
        const dv = scale(sub(s.vel, e.vel), dt);
        const dd = dot(dv, dv);
        const u = dd > 0 ? clamp(-dot(rel, dv) / dd, 0, 1) : 0;
        const c = addScaled(rel, dv, u);
        if (dot(c, c) <= e.spec.radius * e.spec.radius * (e.hitScale || 1)) { hit = e; break; }
      }
      if (hit) {
        const dmg = (hit.kind === 'interceptor' && s.gun.damageSmall) || s.gun.damage;
        this.damage(hit, dmg, s);
      } else if (s.life > 0 && len(s.pos) > R_EARTH) keep.push(s);
    }
    this.shots = keep;
  }

  damage(e, dmg, shot) {
    if (!e.alive || e.invulnerable) return;
    e.hull = Math.max(0, e.hull - dmg);
    e.lastHit = this.time;
    e.lastHitBy = shot ? shot.from : null;
    this.emit('hit', { id: e.id, kind: e.kind, pos: shot ? shot.pos.slice() : e.pos.slice(), by: shot && shot.kind });
    if (e.hull <= 0 && !e.noKill) {
      e.alive = false;
      this.emit('destroyed', { id: e.id, kind: e.kind, name: e.name, pos: e.pos.slice() });
    }
  }

  byId(id) { return this.entities.find(e => e.id === id); }
}

/** Unit vectors of the local orbit frame at geocentric (pos, vel): up (away from Earth), along the path, and across. */
export function orbitFrame(pos, vel) {
  const up = norm(pos);
  const across = norm([up[1] * vel[2] - up[2] * vel[1], up[2] * vel[0] - up[0] * vel[2], up[0] * vel[1] - up[1] * vel[0]]);
  const along = [across[1] * up[2] - across[2] * up[1], across[2] * up[0] - across[0] * up[2], across[0] * up[1] - across[1] * up[0]];
  return { up, along, across };
}
export { add, qRot };
