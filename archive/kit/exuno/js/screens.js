// The Noah Protocol (unofficial fan game): Ex Uno screens built from kit parts. Uses only kit classes and the theme's
// --k-* properties, so the look comes from exuno/theme/archive.js. Words specific to these screens are in
// EXU_WORDS (the kit's WORDING_KEYS cover only kit screens).
//   archiveScreen(root)   the archive records (exuno/world/records.js) in the kit's filePanel
//   timelineScreen(root)  the dated world timeline, each entry marked canon / unconfirmed / default
//   exuMapData()          the kit map's data shape, filled from exuno/world/places.js
import { el, clear } from '../../js/dom.js';
import { t } from '../../js/theme.js';
import { filePanel } from '../../js/filepanel.js';
import { ARCHIVE_RECORDS } from '../../../world/records.js';
import { WORLD_TIMELINE, WORLD_END_DATE } from '../../../world/timeline.js';
import { LIFT_SITES, FLEET_ORBITS } from '../../../world/places.js';

export const EXU_WORDS = {
  classbar: 'CONFIDENTIAL // EX-NP // ORC ARCHIVE // FAN-MADE DEMO, NOT AN OFFICIAL EX UNO RELEASE',
  timeline: 'Magna Veritas // Timeline',
  canon: 'Canon', unconfirmed: 'Unconfirmed', default: 'Demo default',
  endDate: 'Second Great Cataclysm: {date}',
  archive: 'ORC archive // Recovered files',
};
const EXU_TONE = { canon: 'ok', unconfirmed: 'warn', default: 'info' };

export function exuMapData() {
  const first = LIFT_SITES[0];
  return {
    sites: LIFT_SITES.map(s => ({ id: s.id, name: s.name, lat: s.lat, lon: s.lon })),
    orbits: FLEET_ORBITS.map(o => ({ id: o.id, incDeg: o.incDeg, raanDeg: o.raanDeg, altKm: o.altKm })),
    view: { lat: Math.round(first.lat), lon: Math.round(first.lon), zoom: 1 },
  };
}

export function archiveScreen(root) {
  const recs = ARCHIVE_RECORDS;
  let current = 0;
  const list = el('ul', { class: 'k-list k-file-list', attrs: { role: 'listbox', tabindex: '0', 'aria-label': EXU_WORDS.archive } });
  const slot = el('div', { class: 'k-file-slot' });
  const section = el('section', { class: 'k-panel k-file-screen', data: { screen: 'archive' } },
    el('div', { class: 'k-panel-head' }, el('h2', { text: EXU_WORDS.archive })),
    el('div', { class: 'k-file-split' }, el('div', { class: 'k-file-side' }, list), slot));
  const rows = recs.map((rec, i) => {
    const li = el('li', { class: 'k-row', id: `x-arc-row-${i}`, data: { action: 'file-pick', ref: rec.ref },
      attrs: { role: 'option', 'aria-selected': 'false' }, on: { click: () => open(i) } },
    el('div', { class: 'k-file-row-title', text: rec.title }),
    el('div', { class: 'k-file-row-meta' }, el('span', { class: 'k-value k-dim', text: rec.ref }), el('span', { class: 'k-dim', text: rec.date })));
    list.appendChild(li);
    return li;
  });
  function open(i, focusPanel) {
    current = Math.max(0, Math.min(recs.length - 1, i));
    rows.forEach((r, j) => r.setAttribute('aria-selected', String(j === current)));
    list.setAttribute('aria-activedescendant', rows[current].id);
    rows[current].scrollIntoView({ block: 'nearest' });
    const panel = filePanel(recs[current]);
    clear(slot).appendChild(panel);
    if (focusPanel) panel.focus();
  }
  list.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    let i = null;
    if (e.key === 'ArrowDown') i = current + 1; else if (e.key === 'ArrowUp') i = current - 1;
    else if (e.key === 'Home') i = 0; else if (e.key === 'End') i = recs.length - 1;
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(current, true); return; }
    if (i == null) return;
    e.preventDefault(); open(i);
  });
  section.addEventListener('kit:close', () => { rows.forEach(r => r.setAttribute('aria-selected', 'false')); clear(slot).appendChild(el('p', { class: 'k-dim k-file-empty', text: t('console.empty') })); list.focus(); });
  root.appendChild(section);
  open(0);
  return { el: section, open, current: () => current };
}

export function timelineScreen(root) {
  const list = el('ol', { class: 'k-list x-timeline', attrs: { tabindex: '0', 'aria-label': EXU_WORDS.timeline } });
  for (const ev of WORLD_TIMELINE) {
    const when = ev.endYear ? `${ev.year}–${ev.endYear}` : (ev.date || String(ev.year));
    list.appendChild(el('li', { class: 'k-row x-timeline-row', data: { id: ev.id } },
      el('span', { class: 'k-value x-timeline-year', text: when }),
      el('div', { class: 'x-timeline-body' },
        el('div', { class: 'k-file-row-title', text: ev.name }),
        el('div', { class: 'k-dim', text: ev.summary })),
      el('span', { class: 'k-chip', data: { tone: EXU_TONE[ev.status] || 'info' }, text: EXU_WORDS[ev.status] || ev.status })));
  }
  const section = el('section', { class: 'k-panel', data: { screen: 'timeline' } },
    el('div', { class: 'k-panel-head' }, el('h2', { text: EXU_WORDS.timeline }),
      el('span', { class: 'k-label', text: EXU_WORDS.endDate.replace('{date}', WORLD_END_DATE) })),
    el('div', { class: 'k-panel-body' }, list));
  root.appendChild(section);
  return { el: section };
}
