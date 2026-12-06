// Bake the real Solar System into an engine EphemerisTable (solar/docs/CONTRACT.md: bakeSolar). A thin wrapper on
// engine bakeEphemeris (engine/js/core/nbody/ephemeris.js): yoshida6, fixed step, quintic Hermite read-back.
// Pure module (browser and Node).
//
// Defaults, with the measurements behind them in solar/docs/SOLAR.md ("Step and sample spacing"):
//   h = 300 s         step-halving self-error at 2097-08-10 is millimetres (the Moon) and below (planets), far
//                     under the model error against Horizons (hundreds of km); h is not the limit.
//   sampleDt = 3600 s quintic Hermite read-back error between samples: Moon about Earth ~1e-4 m, Mercury ~1e-6 m.
//                     A whole number of steps (12 x 300 s), so the samples sit on the step grid and the same
//                     spacing also suits engine NBodyEphemeris({ sys }), which requires that.
import { bakeEphemeris } from '../../engine/js/core/nbody/ephemeris.js';
import { EphemerisTable } from '../../engine/js/core/nbody/ephemeris.js';
import { DAY, END_JD_TDB, jdToT } from './constants.js';

export const DEFAULT_H = 300;
export const DEFAULT_SAMPLE_DT = 3600;
/** The game's span, s: 2089-01-01 to 2097-09-01 TDB. */
export const GAME_T1 = jdToT(END_JD_TDB);

/**
 * @param {object} sys  { ids, parents, gms, state, t } (realSystem() or interloperSystem())
 * @param {object} opts { t1 (s, default the game span's end), h = 300, sampleDt = 3600, t0 = sys.t, scheme }
 * @returns {EphemerisTable} with .stats { steps, wallMs, energyDriftMax, angMomDriftMax }; .meta also records the
 *   frame of `sys` (positions are in that frame).
 */
export function bakeSolar(sys, { t1 = GAME_T1, h = DEFAULT_H, sampleDt = DEFAULT_SAMPLE_DT, t0, scheme } = {}) {
  const opts = { t1, h, sampleDt };
  if (t0 !== undefined) opts.t0 = t0;
  if (scheme !== undefined) opts.scheme = scheme;
  const table = bakeEphemeris(sys, opts);
  table.meta.frame = sys.frame || 'game';
  return table;
}

/** Bytes of a baked table for a span (positions and velocities as float64), without baking it. */
export function bakedBytes(nBodies, span, sampleDt = DEFAULT_SAMPLE_DT) {
  return (Math.ceil(span / sampleDt * (1 - 1e-12)) + 1) * nBodies * 6 * 8;
}

export { EphemerisTable, DAY };
