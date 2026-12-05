// The Noah Protocol (private demo): preview page. The kit's screens and the Ex Uno screens under the Ex Uno
// archive theme, with the kit's Plain theme one key away to show the look is a theme and not a rewrite.
//   ?screen=console|roster|map|archive|timeline|lines   ?theme=exuno-archive|plain   ?seed=N   ?still=1
// Keys: T changes the theme; Shift+1..6 picks a screen. Test hook: window.__exu = { screen(), theme(), setScreen, setTheme }.
import { el, clear } from '../../kit/js/dom.js';
import { registerTheme, applyTheme, listThemes, currentTheme, t } from '../../kit/js/theme.js';
import { consoleScreen } from '../../kit/js/console.js';
import { rosterScreen } from '../../kit/js/personcard.js';
import { mapScreen } from '../../kit/js/mapview.js';
import { linesScreen } from '../../kit/js/hudlines.js';
import { archiveScreen, timelineScreen, exuMapData, EXU_WORDS } from './screens.js';
import archiveTheme from '../theme/archive.js';
import plainTheme from '../../kit/themes/plain.js';

registerTheme(archiveTheme);
registerTheme(plainTheme);

const EXU_SCREENS = [
  ['console', () => t('console.title'), (root, o) => consoleScreen(root, { seed: o.seed, held: o.still, paused: o.still, mapData: exuMapData() })],
  ['roster', () => t('person.list'), (root, o) => rosterScreen(root, { seed: o.seed })],
  ['map', () => t('map.title'), root => mapScreen(root, exuMapData())],
  ['archive', () => t('file.list'), root => archiveScreen(root)],
  ['timeline', () => EXU_WORDS.timeline, root => timelineScreen(root)],
  ['lines', () => t('lines.title'), root => linesScreen(root)],
];

export function startExuGallery(host) {
  const q = new URLSearchParams(location.search);
  const opts = { seed: Number(q.get('seed')) || 1, still: q.get('still') === '1' };
  let screenId = EXU_SCREENS.some(s => s[0] === q.get('screen')) ? q.get('screen') : 'console';
  let current = null;
  const root = el('div', { class: 'k-root k-gallery' });
  const classbar = el('div', { class: 'x-classbar', attrs: { role: 'note' }, text: EXU_WORDS.classbar });
  const screenBtns = EXU_SCREENS.map(([id]) => el('button', { class: 'k-btn', type: 'button', data: { action: 'gallery-screen', id }, on: { click: () => setScreen(id) } }));
  const themeBtns = listThemes().map(th => el('button', { class: 'k-btn', type: 'button', data: { action: 'gallery-theme', id: th.id }, on: { click: () => setTheme(th.id) } }));
  const note = el('span', { class: 'k-label k-gallery-note' });
  const ring = el('span', { class: 'x-ring x-bar-ring', attrs: { 'aria-hidden': 'true' } });
  const bar = el('nav', { class: 'k-gallery-bar' }, ring, ...screenBtns, el('span', { class: 'k-console-spacer' }), note, ...themeBtns);
  const stage = el('main', { class: 'k-gallery-stage' });
  root.append(classbar, bar, stage);
  clear(host).appendChild(root);

  function renderBar() {
    note.textContent = t('gallery.fiction');
    classbar.hidden = currentTheme().id !== 'exuno-archive';
    screenBtns.forEach((b, i) => { b.textContent = EXU_SCREENS[i][1](); b.setAttribute('aria-pressed', String(EXU_SCREENS[i][0] === screenId)); });
    themeBtns.forEach(b => { b.textContent = listThemes().find(th => th.id === b.dataset.id).name; b.setAttribute('aria-pressed', String(b.dataset.id === currentTheme().id)); });
    document.title = `The Noah Protocol: ${EXU_SCREENS.find(s => s[0] === screenId)[1]()}`;
  }
  function keep() {
    const u = new URL(location.href);
    u.searchParams.set('screen', screenId); u.searchParams.set('theme', currentTheme().id);
    try { history.replaceState(null, '', u); } catch (e) { /* file:// in some browsers */ }
  }
  function setScreen(id) {
    if (current && current.destroy) current.destroy();
    clear(stage);
    screenId = id;
    current = EXU_SCREENS.find(s => s[0] === id)[2](stage, opts);
    renderBar(); keep();
  }
  function setTheme(id) { applyTheme(root, id); setScreen(screenId); }
  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 't' || e.key === 'T') {
      const ths = listThemes(); const i = ths.findIndex(th => th.id === currentTheme().id);
      setTheme(ths[(i + 1) % ths.length].id); e.preventDefault();
    } else if (e.shiftKey && /^Digit[1-6]$/.test(e.code)) {
      setScreen(EXU_SCREENS[Number(e.code.slice(5)) - 1][0]); e.preventDefault();
    }
  });
  const api = { screen: () => screenId, theme: () => currentTheme().id, setScreen, setTheme };
  window.__exu = api;
  applyTheme(root, listThemes().some(th => th.id === q.get('theme')) ? q.get('theme') : 'exuno-archive');
  setScreen(screenId);
  return api;
}
