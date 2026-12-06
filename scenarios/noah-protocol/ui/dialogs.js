// The Noah Protocol (unofficial fan game): modal dialogs for the Lift Operations console. One host element holds at most
// one dialog: the start briefing, a decision card, the key index or the end report. Tab stays inside the open
// dialog; Escape closes it unless it needs an answer (a decision card, the start briefing).
//
//   npDialogs(host) -> { open(kind, node, { closable, focus }), close(), kind(), isBlocking() }
//   npCardNode(card, onChoose)   npHelpNode(onClose)   npStartNode(info, onContinue, onNew)   npEndNode(g, onNew, onClose)
import { el, clear } from '../../../kit/js/dom.js';
import { summary } from '../core/game.js';
import { fmtDate, fmtDateTime } from '../core/time.js';
import { EVENT_FICTION_NOTE } from '../core/events.js';
import { NP_WORDS, NP_KEYS, NP_FICTION_LONG } from './words.js';
import { npNum } from './panels.js';

export function npDialogs(host) {
  let kind = null, closable = false, back = null;
  const veil = el('div', { class: 'np-veil', attrs: { hidden: true } });
  host.appendChild(veil);
  function open(k, node, opts = {}) {
    if (!kind) back = document.activeElement;
    kind = k; closable = !!opts.closable;
    clear(veil).appendChild(node);
    veil.hidden = false; veil.dataset.kind = k;
    const f = (opts.focus && node.querySelector(opts.focus)) || node.querySelector('button');
    if (f) f.focus({ preventScroll: true });
  }
  function close() {
    if (!kind) return;
    kind = null; veil.hidden = true; clear(veil); delete veil.dataset.kind;
    if (back && back.isConnected) back.focus({ preventScroll: true });
    back = null;
  }
  veil.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (closable) close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...veil.querySelectorAll('button:not([disabled]), [tabindex="0"]')];
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    const j = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i < 0 || i === f.length - 1 ? 0 : i + 1);
    e.preventDefault(); f[j].focus();
  });
  return { el: veil, open, close, kind: () => kind, closable: () => closable };
}

function npDialogPanel(cls, title, ...kids) {
  const id = 'np-dlg-' + cls;
  return el('section', { class: 'k-panel np-dialog np-dialog-' + cls, attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id } },
    el('div', { class: 'k-panel-head' }, el('h2', { id, text: title })),
    el('div', { class: 'k-panel-body' }, ...kids));
}

export function npCardNode(card, onChoose) {
  const opts = card.options.map(o => el('div', { class: 'np-card-opt' },
    el('button', { class: 'k-btn np-card-btn', type: 'button', data: { action: 'card-option', id: o.id }, on: { click: () => onChoose(o.id) } }, o.label),
    el('div', { class: 'k-dim np-small', text: o.effect })));
  return npDialogPanel('card', card.title,
    el('div', { class: 'np-card-held' }, el('span', { class: 'k-chip', data: { tone: 'warn' }, text: NP_WORDS.cardHeld }),
      el('span', { class: 'k-value k-dim np-small', text: ' ' + fmtDateTime(card.t) + ' UTC' })),
    el('p', { class: 'np-card-text', text: card.text }),
    el('div', { class: 'np-card-opts' }, ...opts),
    el('p', { class: 'k-dim np-small np-fiction', text: EVENT_FICTION_NOTE }));
}

export function npHelpNode(onClose) {
  return npDialogPanel('help', NP_WORDS.keysHead,
    el('dl', { class: 'np-keys' }, ...NP_KEYS.flatMap(([k, w]) => [el('dt', {}, el('span', { class: 'k-kbd', text: k })), el('dd', { text: w })])),
    el('p', { class: 'k-dim np-small', text: 'No key uses Cmd or Ctrl, so browser shortcuts are untouched. A decision card must be answered; Esc does not dismiss it.' }),
    el('div', { class: 'np-fiction-long' }, ...NP_FICTION_LONG.map(s => el('p', { class: 'k-dim np-small np-fiction', text: s }))),
    el('div', { class: 'np-dialog-actions' }, el('button', { class: 'k-btn', type: 'button', data: { action: 'help-close' }, on: { click: onClose } }, NP_WORDS.close)));
}

export function npStartNode(info, onContinue, onNew) {
  const actions = [];
  if (info.save) actions.push(el('button', { class: 'k-btn primary', type: 'button', data: { action: 'continue' }, on: { click: onContinue } },
    `${NP_WORDS.cont} · ${fmtDateTime(info.save.t)} · seed ${info.save.seed}`));
  actions.push(el('button', { class: 'k-btn' + (info.save ? '' : ' primary'), type: 'button', data: { action: 'new-game' }, on: { click: onNew } },
    `${NP_WORDS.newGame} · seed ${info.seed}`));
  return npDialogPanel('start', NP_WORDS.startHead,
    el('div', { class: 'np-start-mark' }, el('span', { class: 'x-ring np-start-ring', attrs: { 'aria-hidden': 'true' } }),
      el('div', {}, el('div', { class: 'k-label', text: 'File EX-NP-2097-LIFT // Recovered console' }), el('div', { class: 'k-label', text: NP_WORDS.command }))),
    el('p', { text: NP_WORDS.startText }),
    el('p', { class: 'k-dim', text: `The Second Great Cataclysm is due on ${fmtDate(info.end)}. Space holds the clock; ? lists the keys.` }),
    el('div', { class: 'np-fiction-long' }, el('p', { class: 'np-small np-fiction', text: info.providerLabel }), ...NP_FICTION_LONG.map(s => el('p', { class: 'k-dim np-small np-fiction', text: s }))),
    el('div', { class: 'np-dialog-actions' }, ...actions));
}

export function npEndNode(g, onNew, onClose) {
  const s = summary(g);
  const row = (label, value, tone) => [el('dt', { class: 'k-label', text: label }), el('dd', { class: 'k-value', data: tone ? { tone } : null, text: value })];
  return npDialogPanel('end', NP_WORDS.endHead,
    el('p', { text: `The Second Great Cataclysm, ${fmtDate(g.t)}. The fleet of the Human Remnant leaves Earth.` }),
    el('dl', { class: 'np-end-grid' },
      ...row('Saved', `${npNum(s.saved)} of ${npNum(s.berths)} berths`, 'ok'),
      ...row('List A · essential skills', npNum(s.skills)),
      ...row('Dependants left behind', npNum(s.dependantsLeftBehind), s.dependantsLeftBehind ? 'warn' : null),
      ...row('List C · ballot', npNum(s.ballot)),
      ...row('Lost in flight', npNum(s.lostPax + s.stranded), s.lostPax + s.stranded ? 'alert' : null),
      ...row('Lifts flown', npNum(s.flown)),
      ...row('Drop-ships lost', `${s.craftLost} of ${g.craft.length}`),
      ...row('Sites lost', String(s.sitesLost))),
    el('div', { class: 'k-label np-sec-label', text: 'Fleet ships' }),
    el('ul', { class: 'k-list np-end-ships' }, ...g.ships.map(sh => el('li', { class: 'np-end-ship' },
      el('span', { text: sh.name }), el('span', { class: 'k-value', text: `${npNum(sh.aboard)} / ${npNum(sh.berths)}` })))),
    el('p', { class: 'k-dim np-small np-fiction', text: 'Demo result. Numbers come from demo-default craft, ships, lists and scripted events; they are not Ex Uno canon.' }),
    el('div', { class: 'np-dialog-actions' },
      el('button', { class: 'k-btn primary', type: 'button', data: { action: 'new-game' }, on: { click: onNew } }, NP_WORDS.newGame),
      el('button', { class: 'k-btn', type: 'button', data: { action: 'end-close' }, on: { click: onClose } }, 'Review board')));
}
