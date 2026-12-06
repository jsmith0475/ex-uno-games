// Time and unit constants of the real Solar System layer (solar/docs/CONTRACT.md, "Time").
//
// Game time t = seconds of TDB since the epoch JD 2484052.5 TDB = 2089-01-01 00:00 TDB:
//   t = (JD - 2484052.5) * 86400.
// Calendar dates are read as TDB on the proleptic Gregorian calendar with 86400 s days (no leap seconds: TDB has
// none). The ~69 s between TDB and UTC is ignored, as the contract states. Pure module (no DOM, no node:*).

/** The epoch, JD (TDB): 2089-01-01 00:00 TDB. */
export const EPOCH_JD_TDB = 2484052.5;
/** End of the span baked for the game, JD (TDB): 2097-09-01 00:00 TDB. */
export const END_JD_TDB = 2487217.5;
/** Seconds per day. */
export const DAY = 86400;
/** The astronomical unit, m (IAU 2012 Resolution B2, exact). */
export const AU = 149597870700;

/** JD (TDB) -> game time t (s). */
export function jdToT(jd) { return (jd - EPOCH_JD_TDB) * DAY; }
/** Game time t (s) -> JD (TDB). */
export function tToJd(t) { return EPOCH_JD_TDB + t / DAY; }

const EPOCH_MS = Date.UTC(2089, 0, 1);
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?)?$/;

/**
 * 'YYYY-MM-DD[THH:MM[:SS[.fff]]]', read as TDB -> game time t (s). Exact for whole seconds (integer arithmetic
 * through Date.UTC, which has no leap seconds, so it counts TDB days of 86400 s).
 */
export function dateToT(s) {
  const m = DATE_RE.exec(String(s).trim());
  if (!m) throw new Error(`dateToT: expected 'YYYY-MM-DD[THH:MM[:SS]]', got '${s}'`);
  const [, Y, Mo, D, h = '0', mi = '0', sec = '0'] = m;
  const mo = Number(Mo), d = Number(D), hh = Number(h), mm = Number(mi), ss = Number(sec);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || hh > 23 || mm > 59 || ss >= 60) throw new Error(`dateToT: bad date '${s}'`);
  const ms = Date.UTC(Number(Y), mo - 1, d, hh, mm, 0);
  if (new Date(ms).getUTCDate() !== d) throw new Error(`dateToT: no such day '${s}'`);
  return (ms - EPOCH_MS) / 1000 + ss;
}

/** Game time t (s) -> 'YYYY-MM-DDTHH:MM:SS' (TDB). Whole seconds, rounded. */
export function tToDate(t) {
  const d = new Date(EPOCH_MS + Math.round(t) * 1000);
  return d.toISOString().slice(0, 19);
}
