// The Noah Protocol (unofficial fan game): the panels of the Lift Operations console. Each builder takes the console
// controller `ui` (see app.js) and returns { el, render(force) }. render() rebuilds only when what it shows has
// changed (a signature string), and keeps keyboard focus on the same control across a rebuild (data-key).
// Every colour, line and face comes from the Ex Uno theme through kit classes and --k-* properties.
//
//   npHeader(ui) npCraftPanel(ui) npMapPanel(ui) npPlanPanel(ui) npManifestPanel(ui) npLogPanel(ui) npListsPanel(ui)
//   npListbox(list, count, get, set)  arrow keys, Home/End, J/K on a role=listbox <ul> with aria-activedescendant
import { el, clear } from '../../../kit/js/dom.js';
import { createMap } from '../../../kit/js/mapview.js';
import { gauge } from '../../../kit/js/hudlines.js';
import { wheelStepper } from '../../../kit/js/wheel.js';
import { liftOptions, freeBerths, siteOf, shipOf, craftOf, craftClass, summary, siteOpenAt } from '../core/game.js';
import { fmtDate, fmtDateTime, fmtDur, fmtTime, MIN_PER_DAY } from '../core/time.js';
import { LISTS, POLICIES } from '../core/lists.js';
import { NP_WORDS, NP_STATUS, NP_LIFT_STATUS, NP_PASS } from './words.js';

const NP_RENDER_MS = 250;             // panels redraw at most four times a second
export const NP_WARP_RATES = [0, 60, 360, 1440];  // game minutes per real second

export function npNum(n) { return Math.round(n).toLocaleString('en-GB'); }
function npChip(text, tone) { return el('span', { class: 'k-chip', data: { tone }, text }); }
function npPanel(cls, tab, title, ...kids) {
  const h = el('h2', { text: title });
  const head = el('div', { class: 'k-panel-head' }, h);
  const panel = el('section', { class: 'k-panel np-panel ' + cls, data: { tab } }, head, ...kids);
  return { panel, head, h };
}
// Rebuild `fn` but keep focus on the control that had it (same data-key) and the body's scroll position.
function npRefocus(scope, fn) {
  const a = document.activeElement;
  const key = a && scope.contains(a) && a.dataset ? a.dataset.key : null;
  fn();
  if (key) { const n = scope.querySelector(`[data-key="${key}"]`); if (n && n !== document.activeElement) n.focus({ preventScroll: true }); }
}
function npThrottle(fn) {
  let sig = null, at = 0;
  return (force, now = performance.now()) => {
    if (!force && now - at < NP_RENDER_MS) return;
    at = now;
    const s = fn.sig();
    if (!force && s === sig) return;
    sig = s; fn.draw();
  };
}

/** Arrow keys on a role=listbox list. get() is the current index, set(i) picks; count() the number of rows. */
export function npListbox(list, count, get, set) {
  list.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const n = count(); if (!n) return;
    const i = get();
    let j = null;
    if (e.key === 'ArrowDown' || e.key === 'j') j = i + 1; else if (e.key === 'ArrowUp' || e.key === 'k') j = i - 1;
    else if (e.key === 'Home') j = 0; else if (e.key === 'End') j = n - 1;
    if (j == null) return;
    e.preventDefault(); e.stopPropagation();
    set(Math.max(0, Math.min(n - 1, j)));
  });
}
// Scroll only the nearest scrolling box so the row shows (scrollIntoView would also move the page and the panel).
function npReveal(row) {
  let sc = row.parentElement;
  while (sc && sc !== document.body) {
    const oy = getComputedStyle(sc).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && sc.scrollHeight > sc.clientHeight + 1) break;
    sc = sc.parentElement;
  }
  if (!sc || sc === document.body || sc.classList.contains('np-grid')) return;   // never scroll the whole phone page
  const r = row.getBoundingClientRect(), b = sc.getBoundingClientRect();
  if (r.top < b.top) sc.scrollTop -= b.top - r.top; else if (r.bottom > b.bottom) sc.scrollTop += Math.min(r.bottom - b.bottom, r.top - b.top);
}
function npMarkSelected(list, rows, i) {
  rows.forEach((r, k) => r.setAttribute('aria-selected', String(k === i)));
  if (rows[i]) {
    list.setAttribute('aria-activedescendant', rows[i].id);
    if (list.dataset.revealed !== rows[i].id) { list.dataset.revealed = rows[i].id; npReveal(rows[i]); }
  } else list.removeAttribute('aria-activedescendant');
}

// ---------------------------------------------------------------- header
export function npHeader(ui) {
  const clock = el('span', { class: 'k-value np-clock', data: { role: 'clock' } });
  const days = el('span', { class: 'k-value np-days', data: { role: 'days' } });
  const warpBtns = NP_WORDS.warps.map((w, i) => el('button', {
    class: 'k-btn np-warp', type: 'button', data: { action: 'warp', warp: String(i), key: 'warp-' + i },
    attrs: { 'aria-pressed': 'false', title: `${w} (key ${i + 1})` }, on: { click: () => ui.setWarp(i) },
  }, el('span', { class: 'np-kbd-hint', attrs: { 'aria-hidden': 'true' }, text: String(i + 1) }), w));
  const nums = {};
  const num = (k, label) => el('div', { class: 'np-num' }, el('span', { class: 'k-label', text: label }), nums[k] = el('span', { class: 'k-value', data: { role: k } }));
  const helpBtn = el('button', { class: 'k-btn np-help-btn', type: 'button', data: { action: 'help', key: 'help' }, attrs: { title: 'Key index (?)' }, on: { click: () => ui.showHelp() } }, '?');
  const reportBtn = el('button', { class: 'k-btn', type: 'button', data: { action: 'report', key: 'report' }, attrs: { hidden: true }, on: { click: () => ui.showEnd() } }, 'Report');
  const header = el('header', { class: 'np-head' },
    el('div', { class: 'np-head-row' },
      el('span', { class: 'x-ring np-ring', attrs: { 'aria-hidden': 'true' } }),
      el('div', { class: 'np-title' }, el('h1', { text: NP_WORDS.title }), el('span', { class: 'k-label np-sub', text: NP_WORDS.command })),
      el('span', { class: 'np-spacer' }),
      el('div', { class: 'np-clockbox' }, el('span', { class: 'k-label', text: NP_WORDS.utc }), clock),
      el('div', { class: 'np-clockbox np-daysbox' }, el('span', { class: 'k-label', text: NP_WORDS.toCataclysm }), days),
      reportBtn, helpBtn),
    el('div', { class: 'np-head-row np-head-row2' },
      el('div', { class: 'np-warpbox', attrs: { role: 'group', 'aria-label': NP_WORDS.warp } }, el('span', { class: 'k-label np-warp-label', text: NP_WORDS.warp }), ...warpBtns),
      el('span', { class: 'np-spacer' }),
      el('div', { class: 'np-nums' }, num('saved', NP_WORDS.saved), num('names', NP_WORDS.namesLeft), num('craft', NP_WORDS.craftActive), num('sites', NP_WORDS.sitesOpen))));
  let lastNums = 0;
  return {
    el: header,
    render(force, now = performance.now()) {
      const g = ui.g;
      clock.textContent = fmtDateTime(g.t);
      days.textContent = ((g.ended ? 0 : (ui.endMin - g.t) / MIN_PER_DAY)).toFixed(1) + ' ' + NP_WORDS.days;
      warpBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === ui.warp)));
      header.dataset.warp = String(ui.warp);
      reportBtn.hidden = !g.ended;
      if (!force && now - lastNums < NP_RENDER_MS) return;
      lastNums = now;
      const s = summary(g);
      nums.saved.textContent = `${npNum(s.saved)} / ${npNum(s.berths)}`;
      nums.names.textContent = npNum(s.namesLeft);
      nums.craft.textContent = `${s.craftActive} / ${g.craft.length}`;
      nums.sites.textContent = `${s.sitesOpen} / ${g.sites.length}`;
    },
  };
}

// ---------------------------------------------------------------- drop-ships
export function npCraftStatus(g, c) {
  if (c.status === 'ready' && c.liftId) return ['Planned', 'info'];
  return NP_STATUS[c.status] || [c.status, 'info'];
}
export function npCraftNote(g, c) {
  if (c.status === 'lost') return c.lostWhy || 'Lost';
  if (c.liftId) { const l = g.lifts.find(x => x.id === c.liftId); if (l) return `${l.id} ${l.status === 'planned' ? 'launch ' + fmtDateTime(l.window.launch) : (NP_LIFT_STATUS[l.status] || [l.status])[0].toLowerCase()}`; }
  if ((c.status === 'turnround' || c.status === 'ferry') && c.readyAt > g.t) return 'Ready ' + fmtDateTime(c.readyAt);
  return 'Free to plan';
}

export function npCraftPanel(ui) {
  const allBtn = el('button', { class: 'k-btn', type: 'button', data: { action: 'all-standing', key: 'all-standing' }, on: { click: () => ui.allStanding() } }, NP_WORDS.allStanding);
  const planBtn = el('button', { class: 'k-btn np-phone-only', type: 'button', data: { action: 'goto-plan', key: 'goto-plan' }, on: { click: () => ui.setTab('plan') } }, 'Plan lift');
  const list = el('ul', { class: 'k-list np-craft-list', attrs: { role: 'listbox', tabindex: '0', 'aria-label': NP_WORDS.craftHead }, data: { key: 'craft-list' } });
  const ferrySel = el('select', { class: 'k-btn np-select', data: { action: 'ferry-site', key: 'ferry-site' }, attrs: { 'aria-label': NP_WORDS.ferry } });
  const ferryBtn = el('button', { class: 'k-btn', type: 'button', data: { action: 'ferry', key: 'ferry' }, on: { click: () => ui.ferry(ferrySel.value) } }, NP_WORDS.ferryGo);
  const foot = el('div', { class: 'np-panel-foot np-ferry' }, el('span', { class: 'k-label', text: NP_WORDS.ferry }), ferrySel, ferryBtn,
    el('span', { class: 'k-dim np-small', text: '14 h hop (fiction)' }));
  const { panel, head } = npPanel('np-craft', 'ships', NP_WORDS.craftHead, el('div', { class: 'k-panel-body np-flush' }, list), foot);
  head.append(el('span', { class: 'np-spacer' }), planBtn, allBtn);
  let rows = [];
  npListbox(list, () => ui.g.craft.length, () => ui.g.craft.findIndex(c => c.id === ui.sel.craft), i => ui.selectCraft(ui.g.craft[i].id));
  list.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); e.stopPropagation(); ui.focusPlan(); } });
  const wheelStep = wheelStepper({ step: 40, idle: 200 });
  list.addEventListener('wheel', e => { const d = wheelStep(e); if (d === null) return; e.preventDefault(); if (d) ui.stepCraft(d); }, { passive: false });
  const fn = {
    sig: () => { const g = ui.g; return JSON.stringify([ui.sel.craft, g.craft.map(c => [c.status, c.siteId, c.standing, c.liftId, c.readyAt > g.t ? c.readyAt : 0]), g.sites.map(s => s.lost), g.lifts.length && g.lifts.filter(l => l.status === 'planned').length]); },
    draw() {
      const g = ui.g;
      npRefocus(panel, () => {
        rows = g.craft.map(c => {
          const cls = craftClass(c), site = siteOf(g, c.siteId), [st, tone] = npCraftStatus(g, c);
          const tog = el('button', { class: 'k-btn np-standing', type: 'button', data: { action: 'standing', id: c.id, key: 'standing-' + c.id },
            attrs: { 'aria-pressed': String(!!c.standing), title: c.standing ? NP_WORDS.standingOn : NP_WORDS.standingOff, disabled: c.status === 'lost' },
            on: { click: e => { e.stopPropagation(); ui.toggleStanding(c.id); } } }, NP_WORDS.standing);
          return el('li', { class: 'k-row np-craft-row', id: 'np-craft-' + c.id, data: { action: 'craft-pick', id: c.id, status: c.status },
            attrs: { role: 'option', 'aria-selected': 'false' }, on: { click: () => { ui.selectCraft(c.id); list.focus({ preventScroll: true }); } } },
          el('span', { class: 'k-value np-cid', text: c.id }),
          el('span', { class: 'np-csite', text: site.place + (site.lost ? ' (lost)' : '') }),
          el('span', { class: 'k-dim np-ccls', text: `${cls.short} · ${cls.pax}` }),
          el('span', { class: 'np-cstat' }, npChip(st, tone), el('span', { class: 'k-dim np-small', text: ' ' + npCraftNote(g, c) })),
          tog);
        });
        clear(list).append(...rows);
        const i = g.craft.findIndex(c => c.id === ui.sel.craft);
        npMarkSelected(list, rows, i);
        const c = craftOf(g, ui.sel.craft);
        const keep = ferrySel.value;
        clear(ferrySel).append(...g.sites.filter(s => !s.lost && (!c || s.id !== c.siteId)).map(s => el('option', { value: s.id, text: s.place })));
        if ([...ferrySel.options].some(o => o.value === keep)) ferrySel.value = keep;
        else if (ui.sel.site && c && ui.sel.site !== c.siteId) ferrySel.value = ui.sel.site;
        ferryBtn.disabled = !c || c.status !== 'ready' || !!c.liftId;
        allBtn.setAttribute('aria-pressed', String(g.craft.filter(x => x.status !== 'lost').every(x => x.standing)));
      });
    },
  };
  return { el: panel, list, render: npThrottle(fn) };
}

// ---------------------------------------------------------------- map
export function npMapOrbits(g, provider) {
  const out = [];
  for (const o of Object.values(g.orbits)) {
    const ships = g.ships.filter(s => s.orbitId === o.id && s.status === 'holding');
    const st = ships.map(s => ({ s, node: provider.state(s.orbit, g.t).nodeLonDeg }));
    const same = st.every(x => x.s.orbit.incDeg === st[0].s.orbit.incDeg && x.s.orbit.altKm === st[0].s.orbit.altKm && Math.abs(x.node - st[0].node) < 0.05);
    for (const x of (same ? st.slice(0, 1) : st)) out.push({ id: same ? o.id : x.s.id, name: same ? o.name : `${o.name} (${x.s.name})`, incDeg: x.s.orbit.incDeg, altKm: x.s.orbit.altKm, raanDeg: x.node });
  }
  return out;
}
function npSiteLabel(g, s) {
  if (s.lost) return `${s.name} (lost)`;
  if (!siteOpenAt(s, g.t)) return `${s.name} (closed)`;
  return s.name;
}

export function npMapPanel(ui) {
  const body = el('div', { class: 'k-panel-body k-map-body np-map-body' });
  const legend = el('div', { class: 'np-legend' });
  const siteLine = el('div', { class: 'np-siteline', attrs: { 'aria-live': 'polite' } });
  const stub = el('div', { class: 'np-stubline k-dim np-small', text: ui.provider.label });
  const { panel, head } = npPanel('np-map', 'map', NP_WORDS.mapHead, body, el('div', { class: 'np-panel-foot np-mapfoot' }, siteLine, legend, stub));
  head.append(el('span', { class: 'np-spacer' }), npChip('Stub windows', 'warn'));
  const g0 = ui.g;
  const first = siteOf(g0, ui.sel.site) || g0.sites[0];
  const map = createMap(body, { sites: g0.sites.map(s => ({ id: s.id, name: s.name, lat: s.lat, lon: s.lon })), orbits: [], view: { lat: 5, lon: Math.round(first.lon), zoom: 1 } });
  body.addEventListener('kit:select', e => { if (e.detail && e.detail.kind === 'site') ui.selectSite(e.detail.id); });
  let siteSig = '', at = 0, infoSig = '';
  function render(force, now = performance.now()) {
    if (!force && now - at < NP_RENDER_MS) return;
    at = now;
    const g = ui.g;
    const sSig = g.sites.map(s => npSiteLabel(g, s)).join('|');
    if (force || sSig !== siteSig) { siteSig = sSig; map.setSites(g.sites.map(s => ({ id: s.id, name: npSiteLabel(g, s), lat: s.lat, lon: s.lon }))); }
    const orbits = npMapOrbits(g, ui.provider);
    map.setOrbits(orbits);
    if (ui.sel.site && map.selected() !== ui.sel.site) map.select(ui.sel.site);
    const s = siteOf(g, ui.sel.site);
    const iSig = JSON.stringify([orbits.map(o => o.name), s && [s.id, npSiteLabel(g, s), Math.round(s.exposure), s.lifted, s.closedUntil > g.t ? s.closedUntil : 0]]);
    if (!force && iSig === infoSig) return;
    infoSig = iSig;
    clear(legend).append(...orbits.map(o => el('span', { class: 'np-orbit-key' }, el('span', { class: 'np-orbit-swatch', attrs: { 'aria-hidden': 'true' } }),
      `${o.name} · i ${o.incDeg.toFixed(1)}° · ${npNum(o.altKm)} km`)));
    if (!s) { clear(siteLine); return; }
    const state = s.lost ? npChip('Lost', 'alert') : !siteOpenAt(s, g.t) ? npChip(`Closed until ${fmtDateTime(s.closedUntil)} (${s.closeCause})`, 'warn') : npChip('Open', 'ok');
    const exp = Math.min(100, Math.round(s.exposure));
    clear(siteLine).append(el('span', { class: 'np-site-name', text: s.name }), state,
      el('span', { class: 'k-dim np-small', text: ` ${s.place}, ${s.lat.toFixed(2)}°, ${s.lon.toFixed(2)}° · lifted ${npNum(s.lifted)} · exposure ${exp}/100` }));
  }
  return { el: panel, map, canvas: body.querySelector('canvas'), render };
}

// ---------------------------------------------------------------- plan
export function npCanPlan(c) { return !!c && (c.status === 'ready' || c.status === 'turnround') && !c.liftId; }

export function npPlanPanel(ui) {
  const craftSel = el('select', { class: 'k-btn np-select', data: { action: 'plan-craft', key: 'plan-craft' }, attrs: { 'aria-label': NP_WORDS.planCraft },
    on: { change: () => ui.selectCraft(craftSel.value) } });
  const craftInfo = el('div', { class: 'k-dim np-small np-craftinfo' });
  const shipList = el('ul', { class: 'k-list np-ship-list', attrs: { role: 'listbox', tabindex: '0', 'aria-label': NP_WORDS.planShip }, data: { key: 'ship-list' } });
  const orderBtns = POLICIES.map(p => el('button', { class: 'k-btn np-order', type: 'button', data: { action: 'plan-policy', id: p.id, key: 'plan-policy-' + p.id },
    attrs: { 'aria-pressed': 'false', title: p.blurb }, on: { click: () => ui.setPlanPolicy(p.id) } }, p.name));
  const orderNote = el('div', { class: 'k-dim np-small' });
  const winList = el('ul', { class: 'k-list np-win-list', attrs: { role: 'listbox', tabindex: '0', 'aria-label': NP_WORDS.planWindows }, data: { key: 'win-list', region: 'plan' } });
  const commitBtn = el('button', { class: 'k-btn primary np-commit', type: 'button', data: { action: 'commit', key: 'commit' }, on: { click: () => ui.commit() } }, NP_WORDS.commit);
  const msg = el('div', { class: 'np-msg', attrs: { 'aria-live': 'polite' }, data: { role: 'plan-msg' } });
  const sec = (label, ...kids) => el('div', { class: 'np-sec' }, el('div', { class: 'k-label np-sec-label', text: label }), ...kids);
  const body = el('div', { class: 'k-panel-body np-plan-body' },
    sec(NP_WORDS.planCraft, el('div', { class: 'np-row-inline' }, craftSel, craftInfo)),
    sec(NP_WORDS.planShip, shipList),
    sec(NP_WORDS.planOrder, el('div', { class: 'np-seg', attrs: { role: 'group', 'aria-label': NP_WORDS.planOrder } }, ...orderBtns), orderNote),
    el('div', { class: 'np-sec np-sec-wins' }, el('div', { class: 'k-label np-sec-label', text: NP_WORDS.planWindows }), winList));
  const foot = el('div', { class: 'np-panel-foot np-commitbar' }, commitBtn, msg);
  const { panel, head } = npPanel('np-plan', 'plan', NP_WORDS.planHead, body, foot);
  head.append(el('span', { class: 'np-spacer' }), el('span', { class: 'k-dim np-small np-provider-tag', text: 'Stub: two-body + J2' }));
  let ships = [], wins = [];
  npListbox(shipList, () => ui.g.ships.length, () => ui.g.ships.findIndex(s => s.id === ui.sel.ship), i => ui.selectShip(ui.g.ships[i].id));
  npListbox(winList, () => wins.length, () => wins.findIndex(w => w.launch === ui.sel.win), i => ui.selectWindow(wins[i].launch));
  const fn = {
    sig: () => {
      const g = ui.g, c = craftOf(g, ui.sel.craft);
      wins = npCanPlan(c) && ui.sel.ship ? liftOptions(g, ui.provider, c.id, ui.sel.ship) : [];
      ui.windows = wins;
      if (!wins.some(w => w.launch === ui.sel.win)) { const w = wins.find(x => x.ok); ui.sel.win = w ? w.launch : null; }
      return JSON.stringify([ui.sel, ui.planPolicy, ui.message, Math.floor(g.t), c && [c.status, c.liftId, c.siteId], wins.map(w => [w.launch, w.why]),
        g.ships.map(s => [s.status, s.aboard, freeBerths(g, s), s.rev]), g.craft.map(x => x.status)]);
    },
    draw() {
      const g = ui.g, c = craftOf(g, ui.sel.craft);
      npRefocus(panel, () => {
        // craft
        const opts = g.craft.map(x => [x.id, `${x.id} · ${craftClass(x).short} · ${siteOf(g, x.siteId).place}${x.status === 'lost' ? ' (lost)' : ''}`]);
        const oSig = JSON.stringify(opts);
        if (oSig !== craftSel.dataset.sig) { craftSel.dataset.sig = oSig; clear(craftSel).append(...opts.map(([v, text]) => el('option', { value: v, text }))); }
        if (c && craftSel.value !== c.id) craftSel.value = c.id;
        if (c) {
          const cls = craftClass(c), [st] = npCraftStatus(g, c);
          craftInfo.textContent = `${cls.name} · ${cls.pax} seats · ${npNum(cls.dvMax)} m/s (GEM, fiction) · ${st}: ${npCraftNote(g, c)}`;
        } else craftInfo.textContent = 'Pick a drop-ship.';
        // ships
        ships = g.ships.map(s => {
          const free = freeBerths(g, s), o = g.orbits[s.orbitId];
          const status = s.status !== 'holding' ? npChip('Departed', 'info') : s.offStationUntil > g.t ? npChip('Off station', 'warn') : s.shifted ? npChip('Moved', 'warn') : npChip('Holding', 'ok');
          return el('li', { class: 'k-row np-ship-row', id: 'np-ship-' + s.id, data: { action: 'ship-pick', id: s.id }, attrs: { role: 'option', 'aria-selected': 'false' },
            on: { click: () => { ui.selectShip(s.id); shipList.focus({ preventScroll: true }); } } },
          el('span', { class: 'np-sname', text: s.name }), status,
          el('span', { class: 'k-dim np-small np-sorbit', text: `${o.name} · ${npNum(s.orbit.altKm)} km` }),
          el('span', { class: 'k-value np-small np-sfree', text: `${npNum(free)} free · ${npNum(s.aboard)} aboard / ${npNum(s.berths)}` }),
          el('span', { class: 'k-value np-small np-ssafe', text: `last safe ${fmtDate(s.lastSafe)}` }));
        });
        clear(shipList).append(...ships);
        npMarkSelected(shipList, ships, g.ships.findIndex(s => s.id === ui.sel.ship));
        // order
        orderBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === ui.planPolicy)));
        const pol = POLICIES.find(p => p.id === ui.planPolicy);
        orderNote.textContent = pol ? pol.blurb + (ui.planPolicy === g.policy ? ' (default)' : '') : '';
        // windows
        const cls = c ? craftClass(c) : null;
        let rows = [];
        if (!c) rows = [el('li', { class: 'k-dim np-empty', text: 'Pick a drop-ship.' })];
        else if (!npCanPlan(c)) rows = [el('li', { class: 'k-dim np-empty', text: `${c.id}: ${npCraftNote(g, c)}. Pick a free drop-ship to plan a lift.` })];
        else if (!wins.length) rows = [el('li', { class: 'k-dim np-empty', text: NP_WORDS.noWindows })];
        else rows = wins.map((w, i) => el('li', { class: 'k-row np-win-row', id: 'np-win-' + i, data: { action: 'window-pick', launch: String(w.launch), ok: String(w.ok) },
          attrs: { role: 'option', 'aria-selected': 'false' }, on: { click: () => { ui.selectWindow(w.launch); winList.focus({ preventScroll: true }); } } },
        el('span', { class: 'k-value np-wlaunch', text: fmtDateTime(w.launch) }),
        el('span', { class: 'k-dim np-small np-win-in', text: 'in ' + fmtDur(w.launch - g.t) }),
        el('span', { class: 'np-small np-wpass', text: NP_PASS[w.pass] || w.pass }),
        el('span', { class: 'k-value np-small np-wdv', data: { tone: w.dv.total > cls.dvMax ? 'alert' : 'ok' }, text: `Δv ${npNum(w.dv.total)} / ${npNum(cls.dvMax)} m/s` }),
        el('span', { class: 'k-value np-small np-wflight', text: 'to dock ' + fmtDur(w.flightMin) }),
        el('span', { class: 'np-wwhy' }, w.ok ? npChip('Go', 'ok') : el('span', { class: 'np-why', text: w.why }))));
        clear(winList).append(...rows);
        const wi = wins.findIndex(w => w.launch === ui.sel.win);
        npMarkSelected(winList, wins.length ? rows : [], wi);
        const w = wins[wi];
        commitBtn.disabled = !(w && w.ok);
        msg.textContent = ui.message ? ui.message.text : (w && w.ok ? `${c.id} from ${siteOf(g, c.siteId).place} to ${shipOf(g, ui.sel.ship).name}, launch ${fmtTime(w.launch)} UTC, up to ${Math.min(cls.pax, freeBerths(g, shipOf(g, ui.sel.ship)))} aboard.` : '');
        msg.dataset.tone = ui.message ? ui.message.tone : 'info';
      });
    },
  };
  return { el: panel, winList, shipList, render: npThrottle(fn) };
}

// ---------------------------------------------------------------- manifest
const NP_ACTIVE = ['planned', 'ascending', 'phasing', 'docked', 'returning'];
export function npManifestLifts(g) {
  const act = g.lifts.filter(l => NP_ACTIVE.includes(l.status)).sort((a, b) => a.window.launch - b.window.launch);
  const past = g.lifts.filter(l => !NP_ACTIVE.includes(l.status)).slice(-40).reverse();
  return act.concat(past);
}
export function npManifestPanel(ui) {
  const list = el('ul', { class: 'k-list np-lift-list', attrs: { role: 'listbox', tabindex: '0', 'aria-label': NP_WORDS.manifestHead }, data: { key: 'lift-list' } });
  const count = el('span', { class: 'k-dim np-small' });
  const { panel, head } = npPanel('np-manifest', 'manifest', NP_WORDS.manifestHead, el('div', { class: 'k-panel-body np-flush' }, list));
  head.append(el('span', { class: 'np-spacer' }), count);
  let lifts = [];
  npListbox(list, () => lifts.length, () => lifts.findIndex(l => l.id === ui.sel.lift), i => { ui.sel.lift = lifts[i].id; fn.draw(); });
  const fn = {
    sig: () => { const g = ui.g; lifts = npManifestLifts(g); return JSON.stringify([ui.sel.lift, lifts.map(l => [l.id, l.status, l.note, l.seats]), Math.floor(g.t / 10)]); },
    draw() {
      const g = ui.g;
      npRefocus(panel, () => {
        const rows = lifts.map(l => {
          const [st, tone] = NP_LIFT_STATUS[l.status] || [l.status, 'info'];
          const site = siteOf(g, l.siteId), ship = shipOf(g, l.shipId);
          const n = l.pax.A + l.pax.B + l.pax.C;
          const when = l.status === 'planned' ? `launch ${fmtDateTime(l.window.launch)} (in ${fmtDur(l.window.launch - g.t)})`
            : ['ascending', 'phasing'].includes(l.status) ? `docks ${fmtDateTime(l.window.arrive)}` : l.status === 'docked' ? `unloading until ${fmtTime(l.undock)}`
              : l.status === 'returning' && l.touchdown ? `lands ${fmtDateTime(l.touchdown)}` : `launch ${fmtDateTime(l.window.launch)}`;
          const load = l.status === 'planned' ? `${l.seats} seats · ${(POLICIES.find(p => p.id === l.policy) || {}).name || l.policy}` : `${n} aboard (A ${l.pax.A} · B ${l.pax.B} · C ${l.pax.C})`;
          const act = l.status === 'planned'
            ? el('button', { class: 'k-btn np-rowbtn', type: 'button', data: { action: 'cancel-lift', id: l.id, key: 'cancel-' + l.id }, on: { click: e => { e.stopPropagation(); ui.cancel(l.id); } } }, NP_WORDS.cancel)
            : (l.status === 'scrubbed' || l.status === 'void') && craftOf(g, l.craftId).status !== 'lost'
              ? el('button', { class: 'k-btn np-rowbtn', type: 'button', data: { action: 'replan', id: l.id, key: 'replan-' + l.id }, on: { click: e => { e.stopPropagation(); ui.replan(l.id); } } }, NP_WORDS.replan)
              : el('span');
          return el('li', { class: 'k-row np-lift-row', id: 'np-lift-' + l.id, data: { action: 'lift-pick', id: l.id, status: l.status }, attrs: { role: 'option', 'aria-selected': 'false' },
            on: { click: () => { ui.sel.lift = l.id; fn.draw(); list.focus({ preventScroll: true }); } } },
          el('span', { class: 'k-value np-lid', text: l.id }),
          el('span', { class: 'np-lroute', text: `${l.craftId} · ${site.place} → ${ship.name}` }),
          el('span', { class: 'np-lstat' }, npChip(st, tone)),
          el('span', { class: 'k-dim np-small np-lwhen', text: `${when} · ${load}` }),
          l.note && !['done', 'docked', 'returning'].includes(l.status) ? el('span', { class: 'np-small np-lnote', data: { tone }, text: l.note + (l.status === 'scrubbed' || l.status === 'void' ? ': re-plan' : '') }) : null,
          act);
        });
        clear(list).append(...(rows.length ? rows : [el('li', { class: 'k-dim np-empty', text: NP_WORDS.manifestEmpty })]));
        npMarkSelected(list, rows, lifts.findIndex(l => l.id === ui.sel.lift));
        const s = summary(g);
        count.textContent = `${s.planned} planned · ${s.flown} flown`;
      });
    },
  };
  return { el: panel, list, render: npThrottle(fn), selectedLift: () => lifts.find(l => l.id === ui.sel.lift) };
}

// ---------------------------------------------------------------- log
export function npLogPanel(ui) {
  const list = el('ol', { class: 'k-list np-log-list' });
  const body = el('div', { class: 'k-panel-body np-flush', attrs: { tabindex: '0', 'aria-label': NP_WORDS.logHead }, data: { key: 'log' } }, list);
  const { panel } = npPanel('np-log', 'log', NP_WORDS.logHead, body);
  body.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { body.scrollTop += 32; e.preventDefault(); } else if (e.key === 'ArrowUp') { body.scrollTop -= 32; e.preventDefault(); }
    else if (e.key === 'Home') { body.scrollTop = 0; e.preventDefault(); } else if (e.key === 'End') { body.scrollTop = body.scrollHeight; e.preventDefault(); }
  });
  const fn = {
    sig: () => { const g = ui.g; const last = g.log[g.log.length - 1]; return `${g.log.length}:${last ? last.t + last.text : ''}`; },
    draw() {
      const g = ui.g;
      clear(list).append(...g.log.slice(-150).reverse().map(e => el('li', { class: 'np-log-row', data: { tone: e.tone } },
        el('span', { class: 'k-value k-dim np-small np-log-t', text: fmtDateTime(e.t) }),
        el('span', {}, npChip({ ok: 'OK', info: 'Info', warn: 'Warn', alert: 'Alert' }[e.tone] || e.tone, e.tone)),
        el('span', { class: 'np-log-text', text: e.text }))));
    },
  };
  return { el: panel, body, render: npThrottle(fn) };
}

// ---------------------------------------------------------------- lists
export function npListsPanel(ui) {
  const grid = el('div', { class: 'np-lists' });
  const orderBtns = POLICIES.map(p => el('button', { class: 'k-btn np-order', type: 'button', data: { action: 'default-policy', id: p.id, key: 'default-policy-' + p.id },
    attrs: { 'aria-pressed': 'false', title: p.blurb }, on: { click: () => ui.setDefaultPolicy(p.id) } }, p.name));
  const note = el('div', { class: 'k-dim np-small' });
  const { panel } = npPanel('np-listspanel', 'ships', NP_WORDS.listsHead, el('div', { class: 'k-panel-body' }, grid,
    el('div', { class: 'np-sec' }, el('div', { class: 'k-label np-sec-label', text: NP_WORDS.defaultOrder }),
      el('div', { class: 'np-seg', attrs: { role: 'group', 'aria-label': NP_WORDS.defaultOrder } }, ...orderBtns), note,
      el('div', { class: 'k-dim np-small', text: 'Lists and loading orders are demo defaults, not Ex Uno canon.' }))));
  const fn = {
    sig: () => JSON.stringify([ui.g.pools, ui.g.saved, ui.g.policy]),
    draw() {
      const g = ui.g;
      npRefocus(panel, () => {
        clear(grid).append(...LISTS.map(l => el('div', { class: 'np-listcard', data: { list: l.id } },
          gauge({ label: `${l.name} · ${l.title}`, value: g.pools[l.id], max: l.start, tone: l.id === 'A' ? 'info' : l.id === 'B' ? 'ok' : 'warn' }),
          el('div', { class: 'np-small np-listnums' }, el('span', { class: 'k-value', text: `${npNum(g.pools[l.id])} names left` }), el('span', { class: 'k-value np-saved', text: `${npNum(g.saved[l.id])} saved` })),
          el('div', { class: 'k-dim np-small', text: l.blurb }))));
        orderBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === g.policy)));
        const p = POLICIES.find(x => x.id === g.policy);
        note.textContent = p ? p.blurb : '';
      });
    },
  };
  return { el: panel, render: npThrottle(fn) };
}
