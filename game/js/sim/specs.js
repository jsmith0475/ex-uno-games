// What each craft can do. Every number here is invented for the game (a placeholder, not Ex Uno canon); the list
// is repeated in docs/PLACEHOLDERS.md. Accelerations are m/s^2, rates are degrees per second.
import { deg } from '../physics/vec.js';

export const SPECS = {
  // Your ship. 400 m carrier-transport: one big drive along the nose, weak thrusters every other way, slow to turn.
  carrier: {
    kind: 'carrier', length: 400, radius: 210, hull: 4000,
    mainAcc: 5.0, rcsAcc: 0.6, maxRate: 10 * deg, angAcc: 5 * deg,
    hangarMouth: [-40, 0, 20],            // ship frame (x right, y up, -z nose), metres
    hangarApproach: [-320, 0, 20],
    pdc: { range: 2800, rate: 5, life: 0.9, speed: 1800, damage: 2 },
    boost: { mult: 2.0, cap: 5.0, rate: 1.0, regen: 0.28 },
  },
  // 18 m interceptor: strong drive, thrusters every way, turns fast. Flies with or without flight assist.
  interceptor: {
    kind: 'interceptor', length: 18, radius: 9, hull: 100,
    fwdAcc: 60, revAcc: 40, latAcc: 35, maxRate: 110 * deg, angAcc: 420 * deg,
    maxSetSpeed: 1200, lateralSpeed: 60, regen: 3, regenDelay: 5,
    gun: { speed: 1500, life: 2.0, rate: 8, damage: 3, spread: 0.004 },
    missile: { count: 6, speed: 950, acc: 280, turnRate: 3.4, life: 8.5, damage: 95, lockTime: 1.0, lockRange: 6500, lockCone: 0.35 },
    flares: 8,
    boost: { mult: 2.2, cap: 4.5, rate: 1.0, regen: 0.35 },
  },
  // 40 m raider built from scrap: slower, tougher, a heavier slow gun.
  raider: {
    kind: 'raider', length: 40, radius: 20, hull: 300, breakOffAt: 0.3,
    fwdAcc: 26, revAcc: 20, latAcc: 18, maxRate: 60 * deg, angAcc: 160 * deg,
    gun: { speed: 900, life: 2.4, rate: 1.6, damage: 4, damageSmall: 7, spread: 0.02 },
    missile: { count: 2, speed: 780, acc: 210, turnRate: 2.2, life: 7, damage: 34, cool: 12 },
  },
  // 120 m GEM drop-ship: flown by its own gravity drive along a set path; 800 people each.
  lifter: { kind: 'lifter', length: 120, radius: 55, hull: 400, seats: 800 },
  // 30 m tug: slow, strong, no gun. Its grapple takes hold of anything small that it meets gently.
  tug: {
    kind: 'tug', length: 30, radius: 14, hull: 220,
    fwdAcc: 30, revAcc: 30, latAcc: 24, maxRate: 70 * deg, angAcc: 260 * deg,
    maxSetSpeed: 700, lateralSpeed: 50, regen: 2, regenDelay: 6,
    grapple: { range: 60, speed: 18 },
  },
  // Things met along the way.
  pod: { kind: 'pod', length: 9, radius: 7, hull: 40 },
  debris: { kind: 'debris', length: 20, radius: 12, hull: 14 },
  wreck: { kind: 'wreck', length: 420, radius: 220, hull: 1e9 },
  buoy: { kind: 'buoy', length: 12, radius: 8, hull: 1e9 },
  // Cargo and yard work (Act 2).
  crate: { kind: 'crate', length: 14, radius: 8, hull: 60 },
  section: { kind: 'section', length: 90, radius: 34, hull: 2000 },
  barge: { kind: 'barge', length: 110, radius: 45, hull: 420 },
  // The Ark Yard at the stable point behind the Moon, and what it builds.
  yard: { kind: 'yard', length: 1500, radius: 700, hull: 1e9 },
  ark: { kind: 'ark', length: 1300, radius: 600, hull: 9000 },
  // A lifter with the captain at its controls (Act 3): the same hull, flown by hand.
  lifterHelm: { kind: 'lifter', length: 120, radius: 55, hull: 400, seats: 800,
    fwdAcc: 22, revAcc: 22, latAcc: 16, maxRate: 30 * deg, angAcc: 70 * deg, maxSetSpeed: 900, lateralSpeed: 40, regen: 0, regenDelay: 9 },
  // An old navy cruiser, 320 m: slow, armoured, with turrets that reach a long way.
  cruiser: { kind: 'cruiser', length: 320, radius: 120, hull: 6000, turret: { speed: 1500, life: 6, rate: 2.5, damage: 6, spread: 0.007, range: 8000 }, pdc: { range: 2600, rate: 4, life: 0.9, speed: 1800, damage: 2 } },
  // Hale's own ship: a raider hull three times the size, built to carry people, not to fight.
  flagship: { kind: 'raider', scale: 3, length: 120, radius: 60, hull: 2400 },
  // A town-built hauler with a salvaged gravity drive.
  hauler: { kind: 'hauler', length: 150, radius: 62, hull: 900 },
  // Lift terminal: wheel station 520 m across.
  station: { kind: 'station', length: 520, radius: 270, hull: 1e9 },
};
