// The Noah Protocol, Lift Operations: the page the game opens on. It keeps the campaign (lifts/core/campaign.js),
// sends the player to the flight page for each lift, and takes the result back when they return.
// Unofficial fan game: every person, number and date is a placeholder, not Ex Uno canon.
//
//   startLifts(mount, { storage, flightUrl, deskUrl, go }) -> api   (api.state(), api.fly(id), api.sendOnGuidance(), api.reset())
// Test hooks: [data-lf="..."] on every control, the mount's data-view ('intro' | 'pad' | 'over').
import { LF_KEY, LF_SHIP, LF_LIFTER, LF_LIST, LF_END_DAY, LF_MAX_SEATS, LF_STEP_SEATS, lfNew, lfNext, lfApply, lfSendOnGuidance, lfOver, lfSummary, lfManifest, lfDate, lfSave, lfLoad } from '../core/campaign.js';
import { WN_RELEASES, wnDayLabel } from '../../desk/core/whatsnew.js';

const LF_RESULT_KEY = 'exuno-np.flight.result.v1';   // written by the flight page (engine/js/np/np.js)
const LF_INTRO_KEY = 'exuno-np.campaign.intro.v1';

function lfEl(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k) n.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
  return n;
}
const lfPlural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const LF_STEP_NAME = { ascent: 'the ascent', rendezvous: 'the chase', dock: 'the docking' };

export function startLifts(mount, opts = {}) {
  let storage = opts.storage;
  if (!storage) { try { storage = window.localStorage; storage.getItem(LF_KEY); } catch { storage = null; } }
  const get = k => { try { return storage ? storage.getItem(k) : null; } catch { return null; } };
  const set = (k, v) => { try { if (storage) { if (v === null) storage.removeItem(k); else storage.setItem(k, v); } } catch { /* full or private */ } };
  const flightUrl = opts.flightUrl || 'flight/';
  const deskUrl = opts.deskUrl || 'desk/';
  const go = opts.go || (url => { window.location.href = url; });

  let c = lfLoad(get(LF_KEY)) || null;
  let fresh = !c;
  if (!c) c = lfNew((Date.now() % 100000) + 1);
  let introSeen = get(LF_INTRO_KEY) === '1';
  let banner = null;          // the log entry made by the flight just flown
  let showManifest = false;
  const save = () => set(LF_KEY, lfSave(c));

  // a result waiting from the flight page
  (function takeResult() {
    const raw = get(LF_RESULT_KEY);
    if (!raw) return;
    set(LF_RESULT_KEY, null);
    let r = null;
    try { r = JSON.parse(raw); } catch { r = null; }
    if (!r || r.auto || lfOver(c) || r.lift !== c.n) return;
    banner = lfApply(c, r);
    fresh = false; introSeen = true; set(LF_INTRO_KEY, '1');
    save();
  })();

  mount.classList.add('lf-root');
  const dialogs = lfEl('div', { class: 'lf-dialogs' });

  function dialog(id, title, body, buttons) {
    const box = lfEl('div', { class: 'lf-modal', 'data-lf': id, role: 'dialog', 'aria-label': title },
      lfEl('div', { class: 'lf-sheet' }, lfEl('h2', { text: title }), body,
        lfEl('div', { class: 'lf-row' }, buttons.map(b => lfEl('button', { class: 'lf-btn' + (b.primary ? ' primary' : '') + (b.alert ? ' alert' : ''), type: 'button', 'data-lf': b.id, text: b.label,
          onclick: () => { box.remove(); if (b.run) b.run(); } })))));
    dialogs.appendChild(box);
    const f = box.querySelector('.primary') || box.querySelector('button');
    if (f) { try { f.focus({ preventScroll: true }); } catch { /* ignore */ } }
    return box;
  }

  function fly(id) {
    const lift = lfNext(c); if (!lift) return false;
    const o = lift.options.find(x => x.id === id); if (!o || o.locked) return false;
    save();
    go(flightUrl + '?np=' + o.mission + '&lift=' + lift.n + '&seats=' + lift.seats + '&back=../');
    return true;
  }
  function watch() { go(flightUrl + '?np=lift&auto=1&back=../'); }
  function sendOnGuidance() {
    const lift = lfNext(c); if (!lift) return;
    dialog('guidance-box', 'Send lift ' + String(lift.n).padStart(2, '0') + ' on guidance?',
      lfEl('p', { text: lift.proving ? 'The proving flight goes up with nobody at the stick. It counts as flown, and you learn nothing from it.'
        : 'Guidance flies it with a safety margin: ' + lift.guidanceSeats + ' of the ' + lift.seats + ' seats are filled. The cleared load does not grow.' }),
      [{ id: 'guidance-no', label: 'Not yet' }, { id: 'guidance-yes', label: 'Send it', primary: true, run: () => { banner = lfSendOnGuidance(c); save(); draw(); } }]);
  }
  function reset() {
    dialog('reset-box', 'Start a new campaign?', lfEl('p', { text: 'The calendar goes back to 2 January 2097 and the log is cleared. This cannot be undone.' }),
      [{ id: 'reset-no', label: 'Keep this one' }, { id: 'reset-yes', label: 'New campaign', alert: true, run: () => { c = lfNew((Date.now() % 100000) + 1); banner = null; fresh = true; save(); draw(); } }]);
  }
  function whatsNew() {
    dialog('whatsnew-box', "What's new", lfEl('div', { class: 'lf-scroll' }, WN_RELEASES.slice(0, 8).map(r => lfEl('div', { class: 'lf-wn' },
      lfEl('small', { text: wnDayLabel(r.date) }), lfEl('b', { text: r.title }), lfEl('p', { text: r.text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') })))),
    [{ id: 'whatsnew-close', label: 'Close', primary: true }]);
  }
  function about() {
    dialog('about-box', 'About this game', lfEl('div', {},
      lfEl('p', { text: 'An unofficial, fan-made game set in the world of Ex Uno, which belongs to Jon Hill. It is a work in progress. The people, the lifter, the ship, the seat numbers and the dates between lifts are placeholders, not canon.' }),
      lfEl('p', { text: 'The flights are real orbital flight at reduced scale: the Earth you fly around is about one tenth the true size, so a launch takes minutes, not most of an hour. Gravity, staging, rendezvous and docking all work the way they do in life.' }),
      lfEl('p', { text: 'Your campaign is saved in this browser only.' })),
    [{ id: 'about-close', label: 'Close', primary: true }]);
  }

  function tile(label, value, sub, id) { return lfEl('div', { class: 'lf-tile', 'data-lf': id }, lfEl('i', { text: label }), lfEl('b', { text: value }), sub ? lfEl('small', { text: sub }) : null); }
  function logLine(e) {
    const what = e.outcome === 'docked'
      ? (e.proving ? 'Proving flight docked.' : lfPlural(e.delivered, 'person', 'people') + ' aboard ' + LF_SHIP + '.')
      : e.outcome === 'lost' ? (e.lost ? 'Lifter lost with ' + lfPlural(e.lost, 'person', 'people') + '.' : 'Lifter lost.') : 'Aborted. Nobody flew.';
    const how = e.mission === 'guidance' ? 'On guidance.' : e.hand && e.hand.length ? 'By hand: ' + e.hand.map(s => LF_STEP_NAME[s]).join(', ') + '.' : e.outcome === 'docked' ? 'Guidance flew each step.' : '';
    return lfEl('li', { class: 'lf-log-' + e.outcome, 'data-lf': 'log-line' },
      lfEl('span', { class: 'lf-log-n', text: 'Lift ' + String(e.n).padStart(2, '0') }), lfEl('span', { class: 'lf-log-d', text: lfDate(e.day) }),
      lfEl('span', { class: 'lf-log-t', text: what + (how ? ' ' + how : '') + (e.earned ? ' Cleared load +' + e.earned + '.' : '') }));
  }
  function bannerNode() {
    if (!banner) return null;
    const e = banner;
    const title = e.outcome === 'docked' ? (e.proving ? 'The proving flight docked.' : lfPlural(e.delivered, 'person is', 'people are') + ' aboard ' + LF_SHIP + '.')
      : e.outcome === 'lost' ? (e.lost ? 'The lifter and ' + lfPlural(e.lost, 'person', 'people') + ' were lost.' : 'The lifter was lost.') : 'The lift was aborted.';
    const lines = [];
    if (e.outcome === 'docked' && e.mission !== 'guidance') lines.push(e.hand.length ? 'You flew ' + e.hand.map(s => LF_STEP_NAME[s]).join(' and ') + ' by hand.' + (e.earned ? ' The lifter is now cleared for ' + c.seatsCleared + ' seats.' : '') : 'Guidance flew every step, so the cleared load stays at ' + c.seatsCleared + '.');
    if (e.outcome === 'docked' && e.mission === 'guidance') lines.push('Guidance flew it alone, with seats left empty for margin.');
    if (e.outcome === 'lost') lines.push('A replacement lifter takes six weeks. The cleared load is back to the minimum.');
    if (e.outcome === 'aborted') lines.push('The lifter came home. It can go again in nine days.');
    return lfEl('div', { class: 'lf-banner ' + e.outcome, 'data-lf': 'banner', 'data-outcome': e.outcome },
      lfEl('span', { class: 'lf-tag', text: 'Lift ' + String(e.n).padStart(2, '0') + ' // ' + (e.outcome === 'docked' ? 'docked' : e.outcome) }),
      lfEl('b', { text: title }), lines.map(t => lfEl('p', { text: t })));
  }

  function drawIntro() {
    return lfEl('section', { class: 'lf-intro', 'data-lf': 'intro' },
      lfEl('span', { class: 'lf-tag', text: 'Kourou, French Guiana // 2 January 2097' }),
      lfEl('h1', { text: 'You fly the lifter.' }),
      lfEl('p', { text: 'The Earth is freezing and the fleet is waiting in low orbit. It leaves on 10 August, with whoever is aboard.' }),
      lfEl('p', { text: 'Your lifter, ' + LF_LIFTER + ', can fly once every three weeks. Each lift carries people from Kourou\'s list up to ' + LF_SHIP + '. You launch, you chase the ship around the planet, you dock. Then you come back for more.' }),
      lfEl('p', { text: 'The first flight is a proving flight with an empty cabin. It starts 120 metres from the ship, so you can learn the last and gentlest part first.' }),
      lfEl('div', { class: 'lf-row left' },
        lfEl('button', { class: 'lf-btn primary', type: 'button', 'data-lf': 'begin', text: 'To the pad', onclick: () => { introSeen = true; set(LF_INTRO_KEY, '1'); save(); draw(); } }),
        lfEl('button', { class: 'lf-btn', type: 'button', 'data-lf': 'watch', text: 'Watch a lift first', onclick: watch })));
  }
  function drawPad(lift) {
    const s = lfSummary(c);
    const people = showManifest && lift.seats ? lfManifest(c, lift.n, lift.seats) : null;
    return [
      lfEl('section', { class: 'lf-tiles' },
        tile('Date', lift.date, null, 'date'),
        tile('Fleet leaves in', lfPlural(lift.daysLeft, 'day', 'days'), '10 Aug 2097', 'days'),
        tile('Aboard the fleet', String(s.delivered), 'of ' + LF_LIST + ' on the list', 'delivered'),
        tile('Cleared load', c.seatsCleared + ' seats', 'limit ' + LF_MAX_SEATS, 'cleared')),
      bannerNode(),
      lfEl('section', { class: 'lf-pad', 'data-lf': 'pad', 'data-lift': lift.n },
        lfEl('span', { class: 'lf-tag', text: 'Lift ' + String(lift.n).padStart(2, '0') + ' // on the pad' + (lift.last ? ' // last window' : '') }),
        lfEl('h1', { text: lift.proving ? 'Proving flight, empty cabin' : lfPlural(lift.seats, 'person', 'people') + ' for ' + LF_SHIP }),
        lfEl('p', { class: 'lf-dim', text: lift.situation }),
        lift.seats ? lfEl('button', { class: 'lf-link', type: 'button', 'data-lf': 'manifest', text: showManifest ? 'Hide the manifest' : 'Who is aboard', onclick: () => { showManifest = !showManifest; draw(); } }) : null,
        people ? lfEl('ul', { class: 'lf-manifest', 'data-lf': 'manifest-list' }, people.map(p => lfEl('li', {}, lfEl('b', { text: p.name }), lfEl('span', { text: p.age + ', ' + p.role })))) : null,
        lfEl('h2', { text: 'How much of it do you fly?' }),
        lfEl('div', { class: 'lf-options' }, lift.options.map(o => lfEl('div', { class: 'lf-option' + (o.locked ? ' locked' : ''), 'data-lf-option': o.id },
          lfEl('b', { text: o.name }), lfEl('small', { text: 'about ' + o.minutes + ' min' + (lift.proving ? '' : ' · up to +' + o.steps.length * LF_STEP_SEATS + ' seats on later lifts') }),
          lfEl('p', { text: o.note }),
          lfEl('button', { class: 'lf-btn primary', type: 'button', 'data-lf': 'fly-' + o.id, disabled: o.locked, text: o.locked ? o.why : 'Fly it', onclick: () => fly(o.id) })))),
        lfEl('div', { class: 'lf-row left' },
          lfEl('button', { class: 'lf-btn', type: 'button', 'data-lf': 'guidance', text: lift.proving ? 'Skip: send it on guidance' : 'Send it on guidance (' + lift.guidanceSeats + ' seats)', onclick: sendOnGuidance }),
          lfEl('button', { class: 'lf-btn', type: 'button', 'data-lf': 'watch', text: 'Watch a lift', onclick: watch }))),
    ];
  }
  function drawOver() {
    const s = lfSummary(c);
    return [bannerNode(), lfEl('section', { class: 'lf-over ' + s.tone, 'data-lf': 'over', 'data-tone': s.tone },
      lfEl('span', { class: 'lf-tag', text: '10 August 2097 // the fleet has left' }),
      lfEl('h1', { text: s.title }),
      lfEl('p', { text: s.text }),
      lfEl('div', { class: 'lf-tiles' },
        tile('Aboard the fleet', String(s.delivered), 'of ' + s.list, 'delivered'), tile('Left at Kourou', String(s.left), null, 'left'),
        tile('Lost in flight', String(s.lost), null, 'lost'), tile('Lifts flown', String(s.flown), s.byHand ? lfPlural(s.byHand, 'step', 'steps') + ' by hand' : null, 'flown')),
      lfEl('div', { class: 'lf-row left' }, lfEl('button', { class: 'lf-btn primary', type: 'button', 'data-lf': 'again', text: 'New campaign', onclick: () => { c = lfNew((Date.now() % 100000) + 1); banner = null; fresh = true; save(); draw(); } })))];
  }

  function draw() {
    const lift = lfNext(c);
    const view = !lift ? 'over' : (fresh && !introSeen ? 'intro' : 'pad');
    mount.dataset.view = view;
    mount.textContent = '';
    mount.append(
      lfEl('div', { class: 'lf-classbar', text: 'UNOFFICIAL FAN GAME // WORK IN PROGRESS // PLACEHOLDERS, NOT CANON' }),
      lfEl('header', { class: 'lf-head' },
        lfEl('div', {}, lfEl('span', { class: 'lf-tag', text: 'UN Joint Space Command' }), lfEl('div', { class: 'lf-title', text: 'NOAH PROTOCOL // LIFT OPERATIONS' })),
        lfEl('nav', { class: 'lf-nav' },
          lfEl('a', { class: 'lf-btn', href: deskUrl, 'data-lf': 'desk', text: 'Review desk' }),
          lfEl('button', { class: 'lf-btn', type: 'button', 'data-lf': 'whatsnew', text: "What's new", onclick: whatsNew }),
          lfEl('button', { class: 'lf-btn', type: 'button', 'data-lf': 'about', text: 'About', onclick: about }))),
      lfEl('main', { class: 'lf-main' },
        view === 'intro' ? drawIntro() : view === 'over' ? drawOver() : drawPad(lift),
        c.log.length ? lfEl('section', { class: 'lf-logbox' }, lfEl('h2', { text: 'Flight log' }), lfEl('ul', { class: 'lf-log', 'data-lf': 'log' }, c.log.slice().reverse().map(logLine))) : null,
        lfEl('section', { class: 'lf-foot' },
          lfEl('p', { text: 'The review desk is the other half of the Protocol: deciding who gets on the list at all. It is its own game, kept beside this one.' }),
          view === 'pad' && c.log.length ? lfEl('button', { class: 'lf-link', type: 'button', 'data-lf': 'reset', text: 'Start a new campaign', onclick: reset }) : null,
          lfEl('p', { class: 'lf-dim', text: 'Fan-made and unofficial. Ex Uno belongs to Jon Hill. Day ' + Math.min(c.day, LF_END_DAY) + ' of ' + LF_END_DAY + '.' }))),
      dialogs);
  }
  draw();
  return { state: () => ({ campaign: JSON.parse(lfSave(c)), view: mount.dataset.view, banner }), fly, sendOnGuidance, watch, reset, draw };
}
