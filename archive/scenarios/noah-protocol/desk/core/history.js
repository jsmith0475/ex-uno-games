// The Noah Protocol, dossier desk: a short record of finished runs on this browser. Pure: the page reads and writes
// the JSON in localStorage (key HS_KEY); these functions only build, add and clean entries. Practice runs are not
// recorded.
//
//   hsEntry(desk, epilogue, whenIso) -> { at, seed, tone, label, reason, saved, seats, needsMet, needsTotal, t } or null
//   hsAdd(list, entry, cap)          -> a new list, newest first, at most cap long; the same run is never added twice
//   hsParse(json)                    -> a clean list from whatever was stored (bad data gives [])
export const HS_KEY = 'noah-protocol:desk:history:v1';
export const HS_CAP = 20;

export function hsEntry(d, ep, whenIso) {
  if (!d || d.tutorial || !d.ended || !ep) return null;
  const f = ep.facts;
  return { at: whenIso, seed: d.seed, tone: ep.tone, label: ep.label, reason: d.endReason, saved: f.saved, seats: f.seats,
    needsMet: f.needsMet, needsTotal: f.needsTotal, t: d.t };
}

const hsSame = (a, b) => a.seed === b.seed && a.t === b.t && a.tone === b.tone && a.saved === b.saved;

export function hsAdd(list, entry, cap = HS_CAP) {
  const old = Array.isArray(list) ? list : [];
  if (!entry) return old.slice(0, cap);
  return [entry, ...old.filter(x => !hsSame(x, entry))].slice(0, cap);
}

export function hsParse(json) {
  let v;
  try { v = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { return []; }
  if (!Array.isArray(v)) return [];
  return v.filter(x => x && typeof x === 'object' && Number.isFinite(x.seed) && typeof x.at === 'string'
    && Number.isFinite(x.saved) && Number.isFinite(x.seats)).slice(0, HS_CAP);
}
