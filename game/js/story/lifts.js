// GEM drop-ships climbing from the ice to a terminal in orbit. They ride their gravity drives along a set path: off
// the pad, swinging up under the terminal, then the slow climb to the docking arms. (Story fiction, not physics.)
import { add, sub, scale, addScaled, len, norm, clamp, qLook, slerpDir } from '../physics/vec.js';
import { R_EARTH, siteDir } from '../physics/earth.js';

const smoother = x => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };

/**
 * Put a convoy of drop-ships into a mission. `climb` is seconds from lift-off to docking; they lifted off `preroll`
 * seconds before the mission starts. Returns { drop-ships, tau() seconds until docking }.
 */
export function liftConvoy(m, { names, site, climb = 750, preroll = 270, blend = 430, seats = 800 }) {
  const alt = m.sc.place.alt, tau = () => climb - preroll - m.time;
  const point = (i, t) => {
    const s = m.station, f = m.frame(s);
    const aL = 2 * alt / (climb * climb);
    const ang = (90 + 120 * i) * Math.PI / 180, spread = 140 * (1 + Math.min(Math.max(t, 0), 200) / 200 * 7);
    const off = add(scale(f.along, Math.cos(ang) * spread), scale(f.across, Math.sin(ang) * spread));
    const below = 330 + (t > 0 ? 0.5 * aL * t * t : 0) * (alt - 330) / alt;
    const N = add(addScaled(s.pos, f.up, -below), off);
    if (t <= 0) return { pos: N, up: f.up, along: f.along };
    const sB = smoother((climb - t) / blend);
    if (sB >= 1) return { pos: N, up: f.up, along: f.along };
    const g = siteDir(site.lat, site.lon, m.world.t), gOff = norm(addScaled(scale(g, R_EARTH), off, 1));
    const dir = slerpDir(gOff, norm(N), sB);
    return { pos: scale(dir, Math.max(R_EARTH + 40, len(N))), up: dir, along: f.along };
  };
  const place = (mm, e, dt) => {
    if (!e.alive) return;
    if (e.stalled) e.delay = (e.delay || 0) + dt;
    const t = tau() + (e.delay || 0), p = point(e.slot, t);
    e.vel = dt > 0 ? scale(sub(p.pos, e.pos), 1 / dt) : mm.station.vel.slice();
    e.pos = p.pos; e.q = qLook(p.along, p.up);
    if (t <= 0 && !e.docked) { e.docked = true; e.noHit = true; mm.world.emit('dock', { id: e.id }); }
  };
  const ships = names.map((name, i) => {
    const e = m.spawn('lifter', { name: 'Drop-ship ' + name, short: name, kinematic: true, slot: i, docked: false, people: seats, prey: true });
    m.movers.push({ e, place }); place(m, e, 0);
    return e;
  });
  return { lifters: ships, tau, seats,
    flying: () => ships.filter(l => l.alive && !l.docked),
    tauOf: l => tau() + (l.delay || 0),
    safe: () => ships.filter(l => l.alive && l.docked).reduce((n, l) => n + l.people, 0),
    panel: () => ({ head: 'DROP-SHIPS', right: tau() > 0 ? 'dock in ' + Math.floor(Math.max(0, tau()) / 60) + ':' + String(Math.round(Math.max(0, tau())) % 60).padStart(2, '0') : 'docked',
      rows: ships.map(l => ({ name: l.short.toUpperCase(), frac: l.hull / l.spec.hull, text: l.alive ? (l.docked ? 'aboard' : String(l.people)) : 'lost', lost: !l.alive, bad: l.hull < l.spec.hull * 0.35 })) }) };
}
