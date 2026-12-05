// The Noah Protocol: a seeded random source whose whole state is one number, so a saved game replays exactly.
//   rand(state) -> [value in [0,1), nextState]     (mulberry32, same as the kit's rng.js)
//   draw(game) -> value, advancing game.rng           int(game, lo, hi)   chance(game, p)
export function rand(state) {
  const a = (state + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}
export function draw(game) { const [v, s] = rand(game.rng); game.rng = s; return v; }
export function int(game, lo, hi) { return lo + Math.floor(draw(game) * (hi - lo + 1)); }
export function chance(game, p) { return draw(game) < p; }
export function seedState(seed) {
  let h = 2166136261 >>> 0; const s = String(seed);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h || 0x9e3779b9;
}
