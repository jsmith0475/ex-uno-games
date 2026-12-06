// The Great Freeze as the game shows it: how far the ice has come down from the poles on a given date, and how
// much of the world's city light is left. Every number here is invented for the game (see docs/PLACEHOLDERS.md).
const T = d => Date.parse(d + 'T00:00:00Z');
// [date, latitude of the ice edge in degrees, share of city lights still burning]
const LINE = [
  ['2089-01-01', 66, 1.00], ['2090-03-21', 66, 1.00], ['2090-12-31', 62, 0.92], ['2091-12-31', 57, 0.80],
  ['2092-12-31', 53, 0.68], ['2093-06-30', 50, 0.58], ['2093-12-31', 48, 0.48], ['2094-12-31', 41, 0.40],
  ['2095-03-14', 36, 0.36], ['2095-12-31', 34, 0.32], ['2096-10-05', 32, 0.28], ['2097-01-17', 31, 0.26],
  ['2097-05-02', 29, 0.24], ['2097-08-10', 28, 0.22],
].map(([d, lat, lights]) => [T(d), lat, lights]);

function at(date, col) {
  const t = typeof date === 'number' ? date : Date.parse(String(date).slice(0, 10) + 'T00:00:00Z');
  if (!(t > LINE[0][0])) return LINE[0][col];
  for (let i = 1; i < LINE.length; i++) if (t <= LINE[i][0]) { const a = LINE[i - 1], b = LINE[i], u = (t - a[0]) / (b[0] - a[0]); return a[col] + (b[col] - a[col]) * u; }
  return LINE[LINE.length - 1][col];
}
/** Latitude (degrees, both hemispheres) that the ice has reached on `date` ('YYYY-MM-DD...'). */
export const iceLat = date => at(date, 1);
/** Share of the world's city lights still on, 0 to 1. */
export const lightsAt = date => at(date, 2);
