// The Noah Protocol (unofficial fan game): the Lift Operations console. One page: header (clock, warp, key numbers),
// drop-ships, the globe with the lift sites and fleet orbits, the lift plan, the manifest, the log and the
// selection lists, laid out as a grid on a desktop and one panel at a time with a tab bar below 760 px.
//
//   startNoahGame(host) -> api (also window.__np, the test hook)
//   api: game(), state(), setWarp(i), toggleHold(), skip(minutes), selectCraft(id), setTab(id), save()
//
// Address: ?seed=N (default 1) for a new game. A game is saved to localStorage every 10 s while the clock runs,
// whenever it is held, and after each plan; the start briefing offers Continue when a save exists.
// Keys (no Cmd/Ctrl; ignored while typing in a field): Space hold/resume, 1-4 clock rate, P plan, N next window,
// Enter commit, O standing orders, X cancel picked lift, M map, ? key index, Esc closes a dialog. Mouse buttons
// 3/4 (MX back/forward) step the drop-ship anywhere except over the globe, where they step sites.
import { el, clear } from '../../../kit/js/dom.js';
import { registerTheme, applyTheme } from '../../../kit/js/theme.js';
import archiveTheme from '../../../kit/exuno/theme/archive.js';
import { LIFT_SITES, FLEET_ORBITS } from '../../../world/places.js';
import { newGame, step, planLift, cancelLift, setStanding, setAllStanding, setPolicy, ferry, choose, pendingCard, loadGame, freeBerths, craftOf, shipOf, siteOf, liftOf } from '../core/game.js';
import { createStubProvider } from '../core/rendezvous.js';
import { GAME_END, fmtDateTime } from '../core/time.js';
import { NP_WORDS, NP_FICTION_SHORT } from './words.js';
import { npHeader, npCraftPanel, npMapPanel, npPlanPanel, npManifestPanel, npLogPanel, npListsPanel, npCanPlan, NP_WARP_RATES } from './panels.js';
import { npDialogs, npCardNode, npHelpNode, npStartNode, npEndNode } from './dialogs.js';

const NP_SAVE_KEY = 'noah-protocol:lift-ops:v1';
const NP_SAVE_EVERY_MS = 10000;
const NP_TABS = ['plan', 'map', 'ships', 'manifest', 'log'];

function npReadSave() {
  try { const s = localStorage.getItem(NP_SAVE_KEY); if (!s) return null; const d = JSON.parse(s); return d && d.game ? d : null; } catch (e) { return null; }
}

export function startNoahGame(host) {
  registerTheme(archiveTheme);
  const q = new URLSearchParams(location.search);
  const seed = Number(q.get('seed')) || 1;
  const provider = createStubProvider();

  const ui = {
    g: newGame({ seed, sites: LIFT_SITES, orbits: FLEET_ORBITS }), provider, endMin: GAME_END,
    warp: 0, resumeWarp: 1, sel: { craft: null, ship: null, site: null, win: null, lift: null },
    planPolicy: 'households', tab: 'plan', message: null, windows: [], started: false,
  };

  // ---- layout
  const root = el('div', { class: 'k-root np-root', data: { tab: ui.tab, screen: 'noah-lift-ops' } });
  const classbar = el('div', { class: 'x-classbar np-classbar', attrs: { role: 'note' } },
    el('span', { class: 'np-cb-long', text: NP_WORDS.classbar }),
    el('span', { class: 'np-cb-short', text: 'CONFIDENTIAL // EX-NP // FAN-MADE DEMO, NOT AN OFFICIAL EX UNO RELEASE' }));
  clear(host).appendChild(root);
  applyTheme(root, 'exuno-archive');

  const header = npHeader(ui);
  const craft = npCraftPanel(ui);
  const mapP = npMapPanel(ui);
  const plan = npPlanPanel(ui);
  const manifest = npManifestPanel(ui);
  const logP = npLogPanel(ui);
  const lists = npListsPanel(ui);
  const grid = el('main', { class: 'np-grid' }, craft.el, mapP.el, plan.el, lists.el, manifest.el, logP.el);
  const foot = el('footer', { class: 'np-foot', attrs: { role: 'note' } },
    el('span', { class: 'k-chip', data: { tone: 'warn' }, text: 'Fiction' }), el('span', { class: 'np-foot-text', text: NP_FICTION_SHORT }));
  const tabBtns = NP_TABS.map(id => el('button', { class: 'k-btn np-tab', type: 'button', data: { action: 'tab', tab: id }, attrs: { 'aria-pressed': 'false' },
    on: { click: () => setTab(id) } }, NP_WORDS.tabs[id]));
  const tabbar = el('nav', { class: 'np-tabs', attrs: { 'aria-label': 'Panels' } }, ...tabBtns);
  root.append(classbar, header.el, grid, foot, tabbar);
  const dialogs = npDialogs(root);
  const panels = [header, craft, mapP, plan, manifest, logP, lists];

  // ---- selection
  function selectCraft(id, fromSite) {
    const c = craftOf(ui.g, id); if (!c) return;
    if (ui.sel.craft !== id) { ui.sel.craft = id; ui.sel.win = null; ui.message = null; }
    if (!fromSite && ui.sel.site !== c.siteId) { ui.sel.site = c.siteId; }
    renderAll(true);
  }
  function stepCraft(d) {
    const list = ui.g.craft;
    const i = list.findIndex(c => c.id === ui.sel.craft);
    const j = i < 0 ? 0 : (i + d + list.length) % list.length;
    selectCraft(list[j].id);
  }
  function selectSite(id) {
    if (!siteOf(ui.g, id) || ui.sel.site === id) return;
    ui.sel.site = id;
    const cur = craftOf(ui.g, ui.sel.craft);
    if (!cur || cur.siteId !== id) {
      const here = ui.g.craft.filter(c => c.siteId === id && c.status !== 'lost');
      const pick = here.find(npCanPlan) || here[0];
      if (pick) { selectCraft(pick.id, true); return; }
    }
    renderAll(true);
  }
  function selectShip(id) { if (ui.sel.ship !== id) { ui.sel.ship = id; ui.sel.win = null; ui.message = null; } renderAll(true); }
  function selectWindow(launch) { ui.sel.win = launch; ui.message = null; plan.render(true); }
  function nextWindow() {
    const ok = ui.windows.filter(w => w.ok);
    if (!ok.length) return;
    const i = ok.findIndex(w => w.launch === ui.sel.win);
    selectWindow(ok[(i + 1) % ok.length].launch);
  }
  function note(text, tone) { ui.message = { text, tone }; }
  function pushLog(tone, text) { ui.g.log.push({ t: ui.g.t, tone, text }); }

  // ---- actions
  function commit() {
    const g = ui.g, c = craftOf(g, ui.sel.craft), ship = shipOf(g, ui.sel.ship);
    const w = ui.windows.find(x => x.launch === ui.sel.win);
    if (!c || !ship || !w) { note('Pick a drop-ship, a fleet ship and a window.', 'warn'); plan.render(true); return null; }
    try {
      const lift = planLift(g, provider, { craftId: c.id, shipId: ship.id, window: w, policy: ui.planPolicy });
      pushLog('info', `${lift.id} planned: ${c.id} from ${siteOf(g, c.siteId).place} to ${ship.name}, launch ${fmtDateTime(lift.window.launch)}, ${lift.seats} seats.`);
      ui.sel.lift = lift.id;
      const next = g.craft.find(x => npCanPlan(x) && !x.standing);
      if (next) { ui.sel.craft = next.id; ui.sel.site = next.siteId; ui.sel.win = null; }
      note(`${lift.id} planned for ${fmtDateTime(lift.window.launch)} UTC.${next ? ` Next free: ${next.id}.` : ''}`, 'ok');
      save();
      renderAll(true);
      return lift;
    } catch (e) { note(String(e.message || e), 'alert'); plan.render(true); return null; }
  }
  function cancel(liftId) {
    if (cancelLift(ui.g, liftId, 'Cancelled by lift operations')) { pushLog('info', `${liftId} cancelled.`); renderAll(true); }
  }
  function replan(liftId) {
    const l = liftOf(ui.g, liftId); if (!l) return;
    ui.sel.ship = l.shipId; selectCraft(l.craftId); setTab('plan'); focusPlan();
  }
  function toggleStanding(id) { const c = craftOf(ui.g, id); if (c) { setStanding(ui.g, id, !c.standing); renderAll(true); } }
  function allStanding() { const on = !ui.g.craft.filter(x => x.status !== 'lost').every(x => x.standing); setAllStanding(ui.g, on); renderAll(true); }
  function setPlanPolicy(id) { ui.planPolicy = id; plan.render(true); }
  function setDefaultPolicy(id) { setPolicy(ui.g, id); ui.planPolicy = id; renderAll(true); }
  function doFerry(siteId) {
    const c = craftOf(ui.g, ui.sel.craft);
    if (c && ferry(ui.g, c.id, siteId)) renderAll(true);
  }
  function setTab(id) {
    if (!NP_TABS.includes(id)) return;
    ui.tab = id; root.dataset.tab = id;
    tabBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === id)));
    renderAll(true);
  }
  function focusPlan() {
    setTab('plan');
    const target = plan.winList;
    target.focus({ preventScroll: true });
    plan.el.scrollIntoView({ block: 'nearest' });
  }

  // ---- clock
  function setWarp(i) {
    if (dialogs.kind() === 'card' || dialogs.kind() === 'start') return;
    if (ui.g.ended) i = 0;
    i = Math.max(0, Math.min(NP_WARP_RATES.length - 1, i | 0));
    if (i > 0) ui.resumeWarp = i;
    const wasRunning = ui.warp > 0;
    ui.warp = i;
    if (wasRunning && i === 0) save();
    header.render(true);
  }
  function toggleHold() { setWarp(ui.warp > 0 ? 0 : ui.resumeWarp || 1); }
  function advance(minutes) {
    const g = ui.g;
    if (g.ended || minutes <= 0) return;
    const r = step(g, provider, minutes);
    if (r.stopped === 'card') {
      if (ui.warp > 0) ui.resumeWarp = ui.warp;
      ui.warp = 0; save(); showCard();
    } else if (r.stopped === 'end') {
      ui.warp = 0; clearSave(); showEnd();
    }
  }
  function showCard() {
    const card = pendingCard(ui.g); if (!card) return;
    dialogs.open('card', npCardNode(card, opt => {
      choose(ui.g, card.id, opt);
      dialogs.close();
      renderAll(true);
      if (pendingCard(ui.g)) { showCard(); return; }
      ui.warp = ui.resumeWarp || 0;
      header.render(true);
    }), { closable: false });
    renderAll(true);
  }
  function showEnd() { dialogs.open('end', npEndNode(ui.g, () => { dialogs.close(); startNew(); }, () => dialogs.close()), { closable: true }); renderAll(true); }
  function showHelp() {
    if (dialogs.kind() === 'help') { dialogs.close(); return; }
    if (dialogs.kind()) return;
    dialogs.open('help', npHelpNode(() => dialogs.close()), { closable: true });
  }

  // ---- saving
  function save() {
    if (!ui.started || ui.g.ended) return;
    try { localStorage.setItem(NP_SAVE_KEY, JSON.stringify({ game: ui.g, ui: { sel: ui.sel, planPolicy: ui.planPolicy, resumeWarp: ui.resumeWarp }, savedAt: Date.now() })); } catch (e) { /* storage full or blocked */ }
  }
  function clearSave() { try { localStorage.removeItem(NP_SAVE_KEY); } catch (e) { /* blocked */ } }
  function resetSelection() {
    const g = ui.g;
    const c = g.craft.find(npCanPlan) || g.craft[0];
    ui.sel = { craft: c.id, ship: (g.ships.find(s => s.status === 'holding' && freeBerths(g, s) > 0) || g.ships[0]).id, site: c.siteId, win: null, lift: null };
    ui.planPolicy = g.policy; ui.message = null;
  }
  function startNew() {
    ui.g = newGame({ seed, sites: LIFT_SITES, orbits: FLEET_ORBITS });
    ui.warp = 0; ui.resumeWarp = 1; ui.started = true;
    resetSelection(); dialogs.close(); save(); renderAll(true);
  }
  function continueSave(d) {
    try { ui.g = loadGame(d.game); } catch (e) { startNew(); return; }
    ui.started = true; ui.warp = 0;
    resetSelection();
    if (d.ui) {
      const s = d.ui.sel || {};
      if (craftOf(ui.g, s.craft)) ui.sel.craft = s.craft;
      if (shipOf(ui.g, s.ship)) ui.sel.ship = s.ship;
      if (siteOf(ui.g, s.site)) ui.sel.site = s.site;
      ui.planPolicy = d.ui.planPolicy || ui.g.policy; ui.resumeWarp = d.ui.resumeWarp || 1;
    }
    dialogs.close(); renderAll(true);
    if (pendingCard(ui.g)) showCard();
  }

  // ---- render loop
  function renderAll(force) { const now = performance.now(); for (const p of panels) p.render(force, now); }
  let last = 0, lastSave = 0;
  function frame(now) {
    const dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
    last = now;
    if (ui.warp > 0 && !dialogs.kind()) advance(NP_WARP_RATES[ui.warp] * dt);
    if (ui.warp > 0 && now - lastSave > NP_SAVE_EVERY_MS) { lastSave = now; save(); }
    for (const p of panels) p.render(false, now);
    requestAnimationFrame(frame);
  }

  // ---- keys
  const typing = n => { const tag = (n && n.tagName) || ''; return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (n && n.isContentEditable); };
  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (dialogs.kind()) {
      // Space would press the focused option: a decision is taken with Enter or a click, never by the clock key.
      if (e.key === ' ' && dialogs.kind() === 'card') { e.preventDefault(); return; }
      if (e.key === '?' && dialogs.kind() === 'help') { e.preventDefault(); dialogs.close(); }
      else if (e.key === 'Escape' && dialogs.closable()) { e.preventDefault(); dialogs.close(); }
      else if (!dialogs.el.contains(e.target)) { const f = dialogs.el.querySelector('button'); if (f) { e.preventDefault(); f.focus(); } }
      return;
    }
    if (typing(e.target)) { if (e.key === 'Escape') e.target.blur(); return; }
    const onCanvas = e.target === mapP.canvas;
    const k = e.key;
    if (k === ' ') { e.preventDefault(); toggleHold(); return; }
    if (/^[1-4]$/.test(k) && !e.shiftKey) { e.preventDefault(); setWarp(Number(k) - 1); return; }
    if (k === '?') { e.preventDefault(); showHelp(); return; }
    if (onCanvas) return;               // the globe keeps its own keys (arrows, + -, 0, [ ], Enter)
    const lower = k.length === 1 ? k.toLowerCase() : k;
    if (lower === 'p') { e.preventDefault(); focusPlan(); }
    else if (lower === 'n') { e.preventDefault(); nextWindow(); }
    else if (lower === 'm') { e.preventDefault(); setTab('map'); mapP.canvas.focus({ preventScroll: true }); }
    else if (lower === 'o') { e.preventDefault(); if (ui.sel.craft) toggleStanding(ui.sel.craft); }
    else if (lower === 'x') {
      const l = manifest.selectedLift();
      if (l && l.status === 'planned') { e.preventDefault(); cancel(l.id); }
    } else if (k === 'Enter') {
      const t = e.target, tag = (t && t.tagName) || '';
      if (tag === 'BUTTON' || tag === 'A') return;
      if (t === document.body || plan.el.contains(t)) { e.preventDefault(); commit(); }
    } else if (k === 'Escape') {
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    }
  });
  // Space on a focused button must not also click it (the clock key wins).
  document.addEventListener('keyup', e => { if (e.key === ' ' && !typing(e.target) && (!dialogs.kind() || dialogs.kind() === 'card')) e.preventDefault(); });

  // ---- mouse: MX back (3) and forward (4) step the drop-ship; never navigate the page away
  root.addEventListener('mouseup', e => {
    if (e.button !== 3 && e.button !== 4) return;
    e.preventDefault();
    if (dialogs.kind() || e.target === mapP.canvas) return;   // the globe steps sites itself
    stepCraft(e.button === 3 ? -1 : 1);
  });
  const swallow = e => { if (e.button === 3 || e.button === 4) e.preventDefault(); };
  root.addEventListener('mousedown', swallow);
  root.addEventListener('auxclick', swallow);

  Object.assign(ui, { selectCraft, stepCraft, selectSite, selectShip, selectWindow, nextWindow, commit, cancel, replan, toggleStanding, allStanding,
    setPlanPolicy, setDefaultPolicy, ferry: doFerry, setTab, focusPlan, setWarp, showHelp, showEnd });

  // ---- start
  resetSelection();
  setTab('plan');
  renderAll(true);
  const saved = npReadSave();
  dialogs.open('start', npStartNode({ save: saved && saved.game && !saved.game.ended ? { t: saved.game.t, seed: saved.game.seed } : null, seed, end: GAME_END, providerLabel: provider.label },
    () => continueSave(saved), () => startNew()), { closable: false });
  requestAnimationFrame(frame);

  const api = {
    game: () => ui.g,
    state: () => ({ t: ui.g.t, warp: ui.warp, resumeWarp: ui.resumeWarp, sel: { ...ui.sel }, tab: ui.tab, dialog: dialogs.kind(), card: !!pendingCard(ui.g), ended: ui.g.ended, windows: ui.windows.length }),
    setWarp, toggleHold, selectCraft, setTab, save, commit,
    skip(minutes) { advance(minutes); renderAll(true); return api.state(); },
  };
  window.__np = api;
  return api;
}
