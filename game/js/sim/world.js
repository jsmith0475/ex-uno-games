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

/** Bounce of two hulls that touch: 0 sticks, 1 is perfectly elastic. */
const RESTITUTION = 0.3;
/** A hull's mass for collisions, in arbitrary units: the cube of its radius (scaled hulls are already larger). */
const massOf = e => Math.pow(e.spec.radius * (e.size || 1), 3);

export class World {
  /** @param {string|number} date mission start, 'YYYY-MM-DDTHH:MM:SS' (TDB) or game seconds */
  constructor(date) {
    this.nb = systemAt(date, 300);
    this.t0 = this.nb.t;
    this.t = this.nb.t;
    this.entities = [];
    this.shots = [];
    this.missiles = [];
    this.flares = [];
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
      gun, from: e.id, kind: e.kind, pdc: !!gun.pdc });
    this.emit(gun.pdc ? 'pdc' : 'shot', { kind: e.kind, id: e.id, pos: muzzle.slice(), dir: dir.slice() });
  }

  /** Launch a guided missile from `e` toward `target`. */
  fireMissile(e, target, spec, muzzle = e.pos) {
    const dir = target ? norm(sub(target.pos, muzzle)) : qRot(e.q, [0, 0, -1]);
    this.missiles.push({
      id: nextId++,
      pos: muzzle.slice(),
      vel: addScaled(e.vel, dir, spec.speed * 0.45),
      dir,
      life: spec.life,
      team: e.team,
      from: e.id,
      kind: e.kind,
      targetId: target ? target.id : null,
      spec,
      hp: 8,
    });
    this.emit('missile', { id: e.id, kind: e.kind, pos: muzzle.slice(), targetId: target ? target.id : null });
  }

  /** Deploy decoy flares from `e` to break incoming missile locks. */
  deployFlare(e) {
    const fwd = qRot(e.q, [0, 0, -1]);
    const right = qRot(e.q, [1, 0, 0]);
    const up = qRot(e.q, [0, 1, 0]);
    for (let i = -1; i <= 1; i++) {
      const side = addScaled(scale(right, i * 38), up, (i === 0 ? 1 : -0.5) * 28);
      const v = add(addScaled(e.vel, fwd, -25), side);
      this.flares.push({ pos: e.pos.slice(), vel: v, life: 2.8, team: e.team, from: e.id });
    }
    this.emit('flare', { id: e.id, pos: e.pos.slice() });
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
    this._collisions();
    this._flares(dt);
    this._missiles(dt);
    this._shots(dt);
  }

  /**
   * Hulls of different sides that touch push apart and trade a kick. The kick is shared by mass (taken as the cube of
   * the hull radius), so a raider that rams the carrier bounces off and barely moves her. Debris and other hazards are
   * left to the mission, which has its own strike rules for them; so are pods, buoys, crates and anything marked noBump.
   */
  _collisions() {
    const list = this.entities;
    const skip = e => !e.alive || e.hidden || e.noHit || e.noBump || e.kinematic || e.team === 'hazard' ||
      e.kind === 'pod' || e.kind === 'buoy' || e.kind === 'crate';
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (skip(a)) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (skip(b) || a.team === b.team) continue;
        const d = sub(b.pos, a.pos);
        const minR = (a.spec.radius + b.spec.radius) * 0.82;
        const dist = len(d);
        if (dist > 0 && dist < minR) {
          const n = scale(d, 1 / dist);
          const ma = massOf(a), mb = massOf(b), wa = mb / (ma + mb), wb = ma / (ma + mb);
          const vn = dot(sub(a.vel, b.vel), n);           // closing speed along the line between centres
          const mid = addScaled(a.pos, n, a.spec.radius * 0.82);
          // separate to just touching, the lighter hull moving more
          const gap = minR - dist;
          a.pos = addScaled(a.pos, n, -gap * wa);
          b.pos = addScaled(b.pos, n, gap * wb);
          if (vn > 0) {
            const dvn = vn * (1 + RESTITUTION);              // change in closing speed; momentum is kept
            a.vel = addScaled(a.vel, n, -dvn * wa);
            b.vel = addScaled(b.vel, n, dvn * wb);
            const dmg = Math.min(45, Math.max(2, vn * 0.14));
            this.emit('collision', { a: a.id, b: b.id, pos: mid, speed: vn });
            this.damage(a, dmg, { pos: mid, from: b.id, kind: b.kind });
            this.damage(b, dmg, { pos: mid, from: a.id, kind: a.kind });
          }
        }
      }
    }
  }

  _flares(dt) {
    const keep = [];
    for (const f of this.flares) {
      f.vel = addScaled(f.vel, this.gravity(f.pos), dt);
      f.pos = addScaled(f.pos, f.vel, dt);
      f.life -= dt;
      if (f.life > 0) keep.push(f);
    }
    this.flares = keep;
  }

  _missiles(dt) {
    const keep = [];
    for (const m of this.missiles) {
      m.life -= dt;
      if (m.life <= 0 || m.hp <= 0) continue;
      let tgt = m.targetId ? this.byId(m.targetId) : null;
      if (tgt && (!tgt.alive || tgt.hidden)) tgt = null;
      // Check if an active decoy flare near the target seduces this missile
      if (tgt && this.flares.length) {
        const decoy = this.flares.find(f => f.team === tgt.team && len(sub(f.pos, tgt.pos)) < 650);
        if (decoy) { tgt = null; m.targetId = null; m.decoyed = true; }
      }
      if (tgt) {
        const rel = sub(tgt.pos, m.pos);
        const dist = len(rel);
        const tGo = Math.min(1.5, dist / Math.max(200, len(sub(tgt.vel, m.vel)) + 350));
        const aim = norm(sub(addScaled(tgt.pos, tgt.vel, tGo), m.pos));
        const cur = m.dir;
        const maxTurn = m.spec.turnRate * dt;
        const c = clamp(dot(cur, aim), -1, 1);
        const ang = Math.acos(c);
        if (ang > 1e-4) {
          const t = Math.min(1, maxTurn / ang);
          m.dir = norm(add(scale(cur, 1 - t), scale(aim, t)));
        }
      }
      const g = this.gravity(m.pos);
      m.vel = addScaled(m.vel, addScaled(g, m.dir, m.spec.acc), dt);
      m.pos = addScaled(m.pos, m.vel, dt);
      // Hit check
      let hit = null;
      for (const e of this.entities) {
        if (!e.alive || e.hidden || e.team === m.team || e.id === m.from || e.noHit) continue;
        const r = e.spec.radius * 1.35 + 18;
        if (len(sub(e.pos, m.pos)) <= r) { hit = e; break; }
      }
      if (hit) {
        this.damage(hit, m.spec.damage, { pos: m.pos.slice(), from: m.from, kind: 'missile' });
        this.emit('missileHit', { pos: m.pos.slice(), targetId: hit.id, kind: hit.kind });
      } else if (len(m.pos) > R_EARTH) {
        keep.push(m);
      }
    }
    this.missiles = keep;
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
