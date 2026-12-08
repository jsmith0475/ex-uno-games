// "What's New" release notes shown on launch when a new update ships, and reachable from the title menu.

export const SEEN_KEY = 'exuno-noah.whatsnew.v1';

export const RELEASES = [
  {
    id: 'combat-and-skirmish',
    date: '2026-12-08',
    title: 'Guided missiles, flares, afterburner boost, PDCs, and Skirmish mode',
    text: 'The Swift interceptor now carries lock-on guided missiles (G), decoy flares (C), and an afterburner boost (Shift) with FOV kick, while Apex raiders fire guided missiles of their own. Capital ships and cruisers fire automated point-defense tracers against incoming missiles and rubble, ships collide with sparks and impact shake, escorts obey Cover/Attack/Hold orders (4/5/6), and Skirmish lets you pick Swift or Windward, Standard or Veteran difficulty, and tracks best runs.',
  },
  {
    id: 'noah-3d-graphics',
    date: '2026-12-08',
    title: 'Volumetric clouds, dynamic lighting, and adaptive graphics',
    text: 'Earth now wears a raymarched volumetric cloud shell with sun-lit silver linings and reddened terminator light. Focused ships cast a dynamic drive glow onto nearby hulls, impacts and explosions flash with pooled point lights, subtle edge chromatic dispersion sharpens the final pass, and an adaptive pixel-ratio governor holds a smooth 60 fps.',
  },
  {
    id: 'act-intros',
    date: '2026-12-08',
    title: 'Act-intro cinematics',
    text: 'Each act now opens with its own intro film (or a title card when video is off), and all four can be replayed anytime from Cinematics on the title menu.',
  },
  {
    id: 'full-campaign',
    date: '2026-12-07',
    title: 'All 25 missions and the live fleet codex',
    text: 'The full three-act story from 2089 to 10 August 2097 is playable end to end, with an interactive 3D ship viewer in The Fleet and real NASA JPL Horizons ephemeris orbits.',
  },
];

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Return entries newer than `seenId` (or all entries if `seenId` is missing or unknown). */
export function unseenReleases(seenId, list = RELEASES) {
  if (!seenId) return list.slice();
  const idx = list.findIndex(r => r.id === seenId);
  return idx === -1 ? list.slice() : list.slice(0, idx);
}

/** Whether the startup What's New screen should open for this visit. */
export function shouldShowWhatsNew(search, storage, list = RELEASES) {
  const flag = new URLSearchParams(search || '').get('whatsnew');
  if (flag === '0') return false;
  if (flag === '1') return true;
  let seen = null;
  try { seen = storage ? storage.getItem(SEEN_KEY) : null; } catch { seen = null; }
  return unseenReleases(seen, list).length > 0;
}

/** Record that the player has seen up to `id`. */
export function markWhatsNewSeen(storage, id = RELEASES[0]?.id) {
  if (!storage || !id) return;
  try { storage.setItem(SEEN_KEY, id); } catch { /* private mode */ }
}

/** Render the What's New card HTML. */
export function whatsNewHtml({ unseen = [], list = RELEASES, onLaunch = false } = {}) {
  const freshIds = new Set(unseen.map(r => r.id));
  const subtitle = freshIds.size > 0
    ? `${freshIds.size} new ${freshIds.size === 1 ? 'update' : 'updates'} since your last visit`
    : 'Recent updates to The Noah Protocol';
  const items = list.map(r => {
    const isNew = freshIds.has(r.id);
    return `<div class="entry${isNew ? ' wn-new' : ''}">
      <div class="eyebrow">${esc(r.date)}${isNew ? ' · <span class="wn-badge">NEW</span>' : ''}</div>
      <p><b>${esc(r.title)}.</b> ${esc(r.text)}</p>
    </div>`;
  }).join('');
  return `<div class="card wide">
    <div class="eyebrow">EX UNO: THE NOAH PROTOCOL · ${esc(subtitle.toUpperCase())}</div>
    <h2>What's New</h2>
    ${items}
    <div class="btns"><button class="go" id="s-wn-ok">${onLaunch ? 'CONTINUE TO GAME' : 'BACK'}</button></div>
  </div>`;
}
