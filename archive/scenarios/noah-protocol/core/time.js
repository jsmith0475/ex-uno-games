// The Noah Protocol: game time. The game clock counts minutes from GAME_EPOCH (UTC). Pure, no DOM.
//   GAME_EPOCH_ISO  '2097-01-01T00:00:00Z'  (demo default start; the design leaves the start year open)
//   GAME_END_ISO    '2097-08-10T00:00:00Z'  (canon: the Second Great Cataclysm, 10 August 2097)
//   isoToMin(iso) / minToDate(min) / fmtDate(min) / fmtDateTime(min) / fmtDur(min) / dayOf(min)
//   julianDate(min) / gmstRad(min)   Earth rotation angle for the window geometry (IAU 1982 GMST, good to ~0.1 s
//                                    over a year, which is far finer than any window in the game)
export const GAME_EPOCH_ISO = '2097-01-01T00:00:00Z';
export const GAME_END_ISO = '2097-08-10T00:00:00Z';
const EPOCH_MS = Date.parse(GAME_EPOCH_ISO);
export const GAME_END = (Date.parse(GAME_END_ISO) - EPOCH_MS) / 60000;
export const MIN_PER_DAY = 1440;

export function isoToMin(iso) { return (Date.parse(iso) - EPOCH_MS) / 60000; }
export function minToDate(min) { return new Date(EPOCH_MS + min * 60000); }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = n => String(n).padStart(2, '0');
export function fmtDate(min) { const d = minToDate(min); return `${p2(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; }
export function fmtTime(min) { const d = minToDate(min); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; }
export function fmtDateTime(min) { return `${fmtDate(min)} ${fmtTime(min)}`; }
export function dayOf(min) { return Math.floor(min / MIN_PER_DAY); }
export function fmtDur(min) {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  if (m < 2 * MIN_PER_DAY) return `${Math.floor(m / 60)} h ${p2(m % 60)} min`;
  return `${Math.floor(m / MIN_PER_DAY)} d ${Math.floor((m % MIN_PER_DAY) / 60)} h`;
}
export function julianDate(min) { return 2440587.5 + (EPOCH_MS + min * 60000) / 86400000; }
export function gmstRad(min) {
  const d = julianDate(min) - 2451545.0;
  const deg = 280.46061837 + 360.98564736629 * d;
  return (((deg % 360) + 360) % 360) * Math.PI / 180;
}
