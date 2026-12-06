// The Noah Protocol: vessel tiers. EVERYTHING HERE IS FICTION for the demo (status 'default'): ex-uno.com gives no
// drop-ship or fleet ship designs, names, sizes or capacities. A reusable craft that reaches orbit in one piece
// with ~9.6-9.9 km/s is beyond any real vehicle; in the story world that is GEM technology, which the game labels
// as fiction and keeps out of the physics checks. The orbits the craft fly to and the windows are real geometry.
export const VESSEL_FICTION_NOTE =
  'Drop-ship classes, fleet ships, capacities and turn-round times are demo defaults, not Ex Uno canon. ' +
  'Their single-stage performance assumes GEM technology (fiction). Jon Hill may replace any of them.';

export const CRAFT_CLASSES = Object.freeze({
  lark: {
    id: 'lark', name: 'Lark-class light lifter', short: 'Lark', pax: 120, dvMax: 9900,
    turnroundMin: 36 * 60, lossPerFlight: 0.004, status: 'default',
  },
  bulwark: {
    id: 'bulwark', name: 'Bulwark-class heavy lifter', short: 'Bulwark', pax: 480, dvMax: 9700,
    turnroundMin: 96 * 60, lossPerFlight: 0.006, status: 'default',
  },
});

// Starting fleet of drop-ships: [call sign, class, home site id]
export const START_CRAFT = [
  ['L-11', 'lark', 'lift-01'], ['L-12', 'lark', 'lift-02'], ['L-14', 'lark', 'lift-03'], ['L-17', 'lark', 'lift-06'],
  ['L-21', 'lark', 'lift-07'], ['L-23', 'lark', 'lift-09'], ['L-26', 'lark', 'lift-04'], ['L-28', 'lark', 'lift-05'],
  ['B-02', 'bulwark', 'lift-01'], ['B-05', 'bulwark', 'lift-03'], ['B-07', 'bulwark', 'lift-08'], ['B-09', 'bulwark', 'lift-06'],
];

// Fleet ships of the Human Remnant that this command loads. Names and numbers are ours.
//   orbit: id of a FLEET_ORBITS entry; argLatDeg: where the ship is in that orbit at the game's start.
export const START_SHIPS = [
  { id: 'hrt-meridian', name: 'HRT Meridian', orbit: 'orbit-holding-low', argLatDeg: 0, berths: 30000, lastSafe: '2097-07-20T00:00:00Z' },
  { id: 'hrt-halcyon', name: 'HRT Halcyon', orbit: 'orbit-holding-low', argLatDeg: 180, berths: 30000, lastSafe: '2097-08-01T00:00:00Z' },
  { id: 'hrt-providence', name: 'HRT Providence', orbit: 'orbit-marshal', argLatDeg: 90, berths: 45000, lastSafe: '2097-07-10T00:00:00Z' },
  { id: 'hrt-constance', name: 'HRT Constance', orbit: 'orbit-marshal', argLatDeg: 270, berths: 45000, lastSafe: '2097-08-06T00:00:00Z' },
  { id: 'hrt-tenacity', name: 'HRT Tenacity', orbit: 'orbit-escort', argLatDeg: 45, berths: 20000, lastSafe: '2097-08-08T00:00:00Z' },
];

/** Minutes a docked craft spends unloading: two hours plus a minute for every two people. */
export function unloadMin(pax) { return 120 + Math.ceil(pax / 2); }
