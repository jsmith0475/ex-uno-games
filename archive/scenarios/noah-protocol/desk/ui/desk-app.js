// The Noah Protocol (unofficial fan game): the dossier desk page. Phone first: one column, the case on top, the choices
// under it, a tab bar for the desk, the line of approved people and the log. On a wide screen the line and the log
// sit beside the desk.
//
//   startDesk(host) -> api (also window.__desk, the test hook)
//   api: desk(), state(), setSpeed(i), skip(minutes), open(dossierId), choose(optionId), check(), newRun(seed), practice(),
//        forceApproach(kind), flight(), flyAuto(fast)   (test hooks for the optional flying moment),
//        sound() (the sound's state), history() (past runs on this browser)
//
// Sound (desk/ui/sound.js): synthesised, quiet, on by default; the header's Sound button mutes it (remembered on this
// browser). The audio starts on the first tap. The end report opens with an epilogue (desk/core/epilogue.js), and
// each finished run (not practice) is added to a short history on this browser, shown on the title menu as Past runs
// with a button to replay its seed (desk/core/history.js).
//
// Startup, as in Starwright: What's New (desk/core/whatsnew.js) when something is new to this browser, then the
// title menu: Play (Continue when a save exists, Practice run, New run), Past runs, Learn (How to play, The world
// of Ex Uno), Options (Sound) and About (About, What's New). The practice run (desk/ui/tutorial.js) is the first
// choice until one has been finished or skipped on this browser. The header's Menu button holds the clock, saves
// and goes back to the title menu.
//
// The title menu's Demo tour (desk/ui/demo.js) plays about a minute of the real desk by itself, on a throw-away desk
// in memory: nothing on this browser is read into it or written while it runs.
//
// Address: ?seed=N for a given run (default: a new random seed each run); ?whatsnew=0 or 1 (see whatsnew.js);
// ?demo=1 starts the demo tour as soon as the page has loaded (&fast=1 runs it eight times quicker, for the checks). The
// run is saved to localStorage every few seconds and after each decision; the menu offers Continue when a save exists.
// Keys (ignored while a dialog is open): Space hold/resume, 1 and 2 clock rate, Left/Right or mouse back/forward
// (MX buttons) step through the cases on the desk, C checks the record.
import { el, svg, clear } from '../../../../kit/js/dom.js';
import { registerTheme, applyTheme } from '../../../../kit/js/theme.js';
import archiveTheme from '../../../../kit/exuno/theme/archive.js';
import { personBadge } from '../../../../kit/js/personcard.js';
import { createStubProvider } from '../../core/rendezvous.js';
import { createNbodyProvider } from '../../core/rendezvous_nbody.js';
import { GAME_END, MIN_PER_DAY, fmtDate, fmtDateTime, fmtDur } from '../../core/time.js';
import { CRAFT_CLASSES } from '../../core/vessels.js';
import { newDesk, advance, decide, checkRecord, answerCard, addCase, raiseCard, pending, nextDeparture, seatsOf, deskReport, loadDesk, fullName, resolveApproach, flOffer, DESK_RULES } from '../core/desk.js';
import { DESK_TAGS } from '../core/dossiers.js';
import { TUT_STEPS } from './tutorial.js';
import { flView } from './flight-view.js';
import { deskEpilogue } from '../core/epilogue.js';
import { hsEntry, hsAdd, hsParse, HS_KEY } from '../core/history.js';
import { sndCreate, sndDiff, SND_KEY } from './sound.js';
import { DEMO_SEED, DEMO_STEPS, DEMO_LAPSE_MIN, demoPick, demoAnswer } from './demo.js';
import { WN_RELEASES, WN_KEY, wnUnseen, wnGroupByDay, wnParts } from '../core/whatsnew.js';

const DK_SAVE_KEY = 'noah-protocol:desk:v1';
const DK_TUTORED_KEY = 'noah-protocol:desk:practised';
const DK_SPEEDS = [0, 120, 240];          // game minutes per real second: hold, 1x (a day in 12 s), 2x
const DK_SPEED_NAMES = ['Hold', '1×', '2×'];
const DK_REPO = 'https://github.com/jsmith0475/ex-uno-games';
const DK_EXUNO = 'https://www.ex-uno.com';
const DK_FICTION = 'Unofficial, fan-made preview, not an official Ex Uno release. Every person, case, number and event at this desk is invented for the demo and is not Ex Uno canon. Seat counts come from computed orbital windows to an invented fleet; the Lifts panel says what the windows model.';

const dkFmtInt = n => Math.round(n).toLocaleString('en-GB');

export function startDesk(host) {
  registerTheme(archiveTheme);
  const q = new URLSearchParams(location.search);
  // Windows from the n-body provider; ?provider=stub keeps the analytic stub (two-body + secular J2) for comparison.
  const provider = q.get('provider') === 'stub' ? createStubProvider() : createNbodyProvider();
  const ui = { snap: null, tut: null, d: null, speed: 1, resume: 1, open: null, sig: '', last: 0, lastSave: 0, acc: 0, dialog: null, stamp: null, flight: null, demo: null };

  let soundOff = false; try { soundOff = localStorage.getItem(SND_KEY) === 'off'; } catch (e) { /* private mode */ }
  const snd = sndCreate({ muted: soundOff });
  // Phones allow sound only after a tap: make the audio context on the first one (and resume it after).
  const unlockSound = () => snd.unlock();
  for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) document.addEventListener(ev, unlockSound, { capture: true, passive: true });

  const root = el('div', { class: 'k-root dk-root', data: { tab: 'desk', screen: 'noah-desk' } });
  clear(host).appendChild(root);
  applyTheme(root, 'exuno-archive');

  // ---------------------------------------------------------------- frame
  const classbar = el('div', { class: 'x-classbar dk-classbar', attrs: { role: 'note' } },
    el('span', { class: 'dk-classbar-full', text: 'EYES ONLY // EX-NP // UNOFFICIAL FAN-MADE PREVIEW, NOT AN OFFICIAL EX UNO RELEASE' }),
    el('span', { class: 'dk-classbar-short', text: 'UNOFFICIAL FAN-MADE PREVIEW' }));
  const clock = el('span', { class: 'k-value dk-clock' });
  const days = el('span', { class: 'k-value dk-days' });
  const speedBtns = DK_SPEEDS.map((s, i) => el('button', { class: 'k-btn dk-speed', type: 'button', data: { action: 'speed', speed: i },
    attrs: { 'aria-pressed': 'false', 'aria-label': i ? `Clock ${DK_SPEED_NAMES[i]}` : 'Hold the clock' }, on: { click: () => setSpeed(i) } }, DK_SPEED_NAMES[i]));
  const tallyItem = () => el('span', { class: 'dk-tally-item' });
  const tallyParts = [tallyItem(), tallyItem(), tallyItem()];
  const tally = el('span', { class: 'k-value dk-tally' }, tallyParts[0], el('span', { class: 'dk-tally-dot', text: ' · ' }), tallyParts[1], el('span', { class: 'dk-tally-dot', text: ' · ' }), tallyParts[2]);
  const soundBtn = el('button', { class: 'k-btn dk-sound', type: 'button', data: { action: 'sound' },
    attrs: { 'aria-label': 'Sound', 'aria-pressed': soundOff ? 'false' : 'true', title: 'Sound on or off' }, on: { click: () => toggleSound() } },
    svg('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true', focusable: 'false' },
      svg('path', { d: 'M4 9h4l5-4v14l-5-4H4z', fill: 'currentColor' }),
      svg('path', { class: 'dk-sound-on', d: 'M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' }),
      svg('path', { class: 'dk-sound-off', d: 'M16 9l5 6M21 9l-5 6', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' })));
  const menuBtn = el('button', { class: 'k-btn dk-menu-btn', type: 'button', data: { action: 'menu' },
    attrs: { 'aria-label': 'Menu', title: 'Hold the clock and open the menu' }, on: { click: () => toMenu() } },
    svg('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true', focusable: 'false' },
      svg('path', { d: 'M4 7h16M4 12h16M4 17h16', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' })));
  const head = el('header', { class: 'dk-head' },
    el('div', { class: 'dk-head-row' },
      el('span', { class: 'x-ring dk-ring', attrs: { 'aria-hidden': 'true' } }),
      el('div', { class: 'dk-title' }, el('h1', { text: 'Review desk' }), el('span', { class: 'k-label', text: 'Noah Protocol // Lift Site 01 · Kourou' })),
      el('div', { class: 'dk-clockbox' }, clock, days)),
    el('div', { class: 'dk-head-row dk-head-row2' }, el('div', { class: 'dk-speeds' }, ...speedBtns), tally, soundBtn, menuBtn));

  function toggleSound() {
    const off = !snd.muted();
    snd.setMuted(off); if (!off) snd.unlock();
    soundBtn.setAttribute('aria-pressed', off ? 'false' : 'true');
    try { localStorage.setItem(SND_KEY, off ? 'off' : 'on'); } catch (e) { /* private mode */ }
    return off;
  }

  const stripLift = el('div', { class: 'dk-strip-lift' });
  const expoBar = el('span', { class: 'dk-meter-fill' });
  const expoText = el('span', { class: 'k-value dk-meter-num' });
  const strip = el('section', { class: 'dk-strip', attrs: { 'aria-label': 'Next lift' } }, stripLift,
    el('div', { class: 'dk-meter', attrs: { title: 'Exposure: how much the town knows. At 100 the site is overrun.' } },
      el('span', { class: 'k-label', text: 'Exposure' }), el('span', { class: 'dk-meter-track' }, expoBar), expoText));

  const coachLabel = el('span', { class: 'k-label dk-coach-label', text: 'Practice run' });
  const coachText = el('p', { class: 'dk-coach-text' });
  const coachBtns = el('div', { class: 'dk-coach-btns' });
  const coach = el('section', { class: 'dk-coach', attrs: { hidden: true, role: 'status', 'aria-live': 'polite' } },
    coachLabel, coachText, coachBtns);

  const tray = el('div', { class: 'dk-tray', attrs: { role: 'tablist', 'aria-label': 'Cases on the desk' } });
  const card = el('div', { class: 'dk-card-slot' });
  const deskP = el('section', { class: 'k-panel dk-panel dk-desk', data: { panel: 'desk' } },
    el('div', { class: 'k-panel-head' }, el('h2', { text: 'On the desk' }), el('span', { class: 'dk-spacer' }), el('span', { class: 'k-value k-dim dk-count' })), tray, card);
  const lineBody = el('div', { class: 'dk-scroll' });
  const lineP = el('section', { class: 'k-panel dk-panel dk-line', data: { panel: 'line' } },
    el('div', { class: 'k-panel-head' }, el('h2', { text: 'Lifts and the line' })), lineBody);
  const logBody = el('ol', { class: 'dk-scroll dk-log' });
  const logP = el('section', { class: 'k-panel dk-panel dk-logp', data: { panel: 'log' } },
    el('div', { class: 'k-panel-head' }, el('h2', { text: 'Site log' })), logBody);
  const main = el('main', { class: 'dk-main' }, deskP, el('div', { class: 'dk-side' }, lineP, logP));
  const tabs = ['desk', 'line', 'log'].map(id => el('button', { class: 'k-btn dk-tab', type: 'button', data: { action: 'tab', tab: id },
    attrs: { 'aria-pressed': id === 'desk' ? 'true' : 'false' }, on: { click: () => setTab(id) } }, { desk: 'Desk', line: 'Lifts', log: 'Log' }[id]));
  const tabbar = el('nav', { class: 'dk-tabs', attrs: { 'aria-label': 'Panels' } }, ...tabs);
  const veil = el('div', { class: 'dk-veil', attrs: { hidden: true } });
  root.append(classbar, head, strip, coach, main, tabbar, veil);

  function setTab(id) {
    root.dataset.tab = id;
    for (const b of tabs) b.setAttribute('aria-pressed', b.dataset.tab === id ? 'true' : 'false');
    render(true);
  }

  // ---------------------------------------------------------------- dialogs
  function openDialog(kind, node) {
    ui.dialog = kind; clear(veil).appendChild(node); veil.hidden = false; veil.dataset.kind = kind;
    const b = node.querySelector('button'); if (b) b.focus({ preventScroll: true });
  }
  function closeDialog() {
    if (ui.flight) { ui.flight.stop(); ui.flight = null; }
    ui.dialog = null; veil.hidden = true; clear(veil); delete veil.dataset.kind;
  }

  // ---------------------------------------------------------------- startup and the title menu
  const dkLink = (label, href) => el('a', { class: 'dk-link', text: label, attrs: { href, target: '_blank', rel: 'noopener noreferrer' } });
  function wnSeen() { try { return localStorage.getItem(WN_KEY); } catch (e) { return null; } }
  function wnMark() { try { localStorage.setItem(WN_KEY, WN_RELEASES[0].id); } catch (e) { /* private mode */ } }

  function startup() {
    const w = q.get('whatsnew');
    const fresh = wnUnseen(wnSeen());
    if (q.get('demo') === '1') { demoStart(); return; }
    if (w === '1' || (w !== '0' && fresh.length)) whatsNew(fresh.length < WN_RELEASES.length ? fresh : []);
    else title();
  }

  function whatsNew(fresh = []) {
    wnMark();
    const ids = new Set(fresh.map(x => x.id));
    const body = el('div', { class: 'dk-dialog-body dk-scroll dk-whatsnew' },
      fresh.length ? el('p', { class: 'dk-wn-count', text: `${fresh.length} new since your last visit.` })
        : el('p', { class: 'k-dim', text: 'What this preview of The Noah Protocol holds, newest first.' }),
      ...wnGroupByDay().map(g => el('section', { data: { day: g.date } },
        el('h3', { class: 'k-label', text: g.label }),
        ...g.entries.map(x => el('div', { class: 'dk-wn-entry' + (ids.has(x.id) ? ' new' : ''), data: { entry: x.id } },
          el('b', null, x.title, ids.has(x.id) ? el('span', { class: 'k-chip dk-wn-new', data: { tone: 'info' }, text: 'New' }) : null),
          el('p', null, ...wnParts(x.text).map(part => typeof part === 'string' ? part : dkLink(part.label, part.href))))))));
    openDialog('whatsnew', el('div', { class: 'k-panel dk-dialog dk-wn', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': "What's New" } },
      el('div', { class: 'k-panel-head' }, el('h2', { text: "What's New" })), body,
      el('div', { class: 'dk-dialog-actions' },
        el('button', { class: 'k-btn primary', type: 'button', data: { action: 'wn-done' }, on: { click: () => title() } }, 'Got it'))));
  }

  function title() {
    if (ui.demo) demoStop();
    if (ui.d && !ui.d.ended && !ui.d.tutorial) save();
    setSpeed(0);
    const saved = dkReadSave();
    const history = dkReadHistory();
    const inPractice = !!(ui.tut && ui.d && ui.d.tutorial);
    // Someone who has finished a real run on this browser no longer needs the practice run put first.
    const tutored = dkTutored();
    const item = (action, label, note, primary, onClick, extra) => el('button', { class: 'k-btn dk-menu-item' + (primary ? ' primary' : ''), type: 'button', data: Object.assign({ action }, extra || {}),
      on: { click: onClick } }, el('span', { class: 'dk-menu-label', text: label }), note ? el('span', { class: 'dk-menu-note', text: note }) : null);
    const group = (id, name, ...kids) => el('section', { class: 'dk-menu-group', data: { group: id }, attrs: { 'aria-label': name } },
      el('h3', { class: 'k-label dk-menu-head', text: name }), ...kids.filter(Boolean));
    const soundOn = !snd.muted();
    const soundItem = item('menu-sound', soundOn ? 'Sound: on' : 'Sound: off', 'quiet, synthesised', false, () => {
      const off = toggleSound();
      soundItem.querySelector('.dk-menu-label').textContent = off ? 'Sound: off' : 'Sound: on';
    });
    soundItem.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
    openDialog('title', el('div', { class: 'dk-title-screen', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'The Noah Protocol' } },
      el('div', { class: 'dk-title-top' },
        el('span', { class: 'x-ring dk-title-ring', attrs: { 'aria-hidden': 'true' } }),
        el('span', { class: 'k-label dk-title-kicker', text: 'Ex Uno // Age of Cataclysms // 2097' }),
        el('h1', { class: 'dk-title-word', text: 'The Noah Protocol' }),
        el('p', { class: 'dk-title-tag', text: 'Two hundred and nineteen days. Not enough seats. You decide who goes.' })),
      el('nav', { class: 'dk-menu', attrs: { 'aria-label': 'Main menu' } },
        group('play', 'Play',
          saved ? item('continue', 'Continue', `your run, ${fmtDate(saved.t).replace(/^0/, '')}`, true, () => { ui.d = saved; ui.snap = null; ui.tut = null; tutTick(); begin(); }) : null,
          inPractice ? item('resume-practice', 'Back to the practice run', 'where you left it', !saved, () => { closeDialog(); ui.sig = ''; render(true); }) : null,
          item('practice', inPractice ? 'Restart the practice run' : 'Practice run', 'five minutes, clock held', !saved && !inPractice && !tutored, () => practice()),
          item('new-run', 'New run', '2 January to 10 August 2097', !saved && !inPractice && tutored, () => startRun())),
        dkPastRuns(history, seed => startRun(seed)),
        group('watch', 'Watch',
          item('demo', 'Demo tour', 'the desk plays itself, about a minute', false, () => demoStart())),
        // on the web site the desk sits beside the flight game (tools/build-site.mjs serves it at desk/)
        /\/desk\/(index\.html)?$/.test(location.pathname) && location.protocol !== 'file:' ? group('fly', 'Fly',
          item('lifts', 'Lift Operations', 'pilot the lifter: launch, chase, dock', false, () => { location.href = '../'; })) : null,
        group('learn', 'Learn',
          el('div', { class: 'dk-menu-row' },
            item('how', 'How to play', null, false, () => howTo()),
            item('world', 'The world of Ex Uno', null, false, () => world()))),
        el('div', { class: 'dk-menu-row dk-menu-pair' },
          group('options', 'Options', soundItem),
          group('about', 'About', el('div', { class: 'dk-menu-row' },
            item('about', 'About', null, false, () => about()),
            item('whatsnew', "What's New", null, false, () => whatsNew()))))),
      el('p', { class: 'k-dim dk-small dk-title-foot', text: DK_FICTION })));
  }

  // A page reached from the title menu: its text, and Back to the menu.
  function page(kind, heading, ...kids) {
    openDialog(kind, el('div', { class: 'k-panel dk-dialog dk-page', data: { page: kind }, attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': heading } },
      el('div', { class: 'k-panel-head' }, el('h2', { text: heading })),
      el('div', { class: 'dk-dialog-body dk-scroll' }, ...kids),
      el('div', { class: 'dk-dialog-actions' },
        el('button', { class: 'k-btn primary', type: 'button', data: { action: 'back' }, on: { click: () => title() } }, 'Back to the menu'))));
  }

  function howTo() {
    page('how', 'Briefing // Review officer, Kourou',
      el('p', { text: 'Kourou, 2 January 2097. The Second Great Cataclysm will end Earth on 10 August. The Human Remnant fleet waits in orbit, and this site\'s lifters carry people up to it.' }),
      el('p', { text: 'You are the review officer. The lists settle most names, and the rest come to you as cases. Approve, and the people in a case join the line for a seat on a lift. Deny, and they stay. Every decision is final. A case left unanswered for five days is turned away.' }),
      el('p', { text: 'You do not choose how many seats there are. Each lift flies in a real launch window to a fleet ship, and its seats for your cases come from the fuel that window leaves spare. The fleet ships leave in July and August, so seats grow scarce.' }),
      el('p', { text: 'A record check costs six hours of the clock and can find what a form hides. Watch exposure: if the town learns too much, the site is overrun and the run ends.' }),
      el('h3', { class: 'k-label', text: 'Keys' }),
      el('p', { class: 'k-dim', text: 'Space holds and resumes the clock, 1 and 2 set its speed, Left and Right step through the cases on the desk, C checks the record. On a phone, the tabs at the bottom switch between the desk, the lifts and the log.' }));
  }

  function world() {
    page('world', 'The world of Ex Uno',
      el('p', null, dkLink('Ex Uno', DK_EXUNO), ' is an open, fan-driven storytelling universe that calls itself "the 21st century\'s first true mythology". Its community helps shape the story, through films, lore and a shared glossary.'),
      el('p', { text: 'Its history runs from the colonisation of the Solar System in the 2020s, through the space navies and the wars of the first space age, to the Age of Cataclysms of 2089 to 2097: a rogue planet called the Interloper, the birth of a new star, Utu, the Great Freeze, and the Second Great Cataclysm that ends Earth on 10 August 2097.' }),
      el('p', { text: 'The Noah Protocol was the United Nations Joint Space Command\'s programme for choosing who would leave and carrying them to orbit, while those not chosen were kept unaware. Fewer than 700 million people got away. They became the Human Remnant.' }),
      el('p', { class: 'k-dim', text: 'This game invents one desk inside that programme. The places, people, cases, craft and numbers are placeholders made up for the game, not Ex Uno canon.' }),
      el('p', null, 'Lore, films and the community: ', dkLink('ex-uno.com', DK_EXUNO), '.'));
  }

  function about() {
    page('about', 'About this preview',
      el('p', { text: 'The Noah Protocol is an unofficial, fan-made game set in the Ex Uno universe, and a work in progress. It is not an official Ex Uno release and is not endorsed by its creators. Ex Uno, its names, story and look belong to Jon Hill, all rights reserved.' }),
      el('p', { text: 'Made by Jerry Smith and written with Claude AI agents. The launch windows behind every seat are computed with real orbital mechanics, from the physics of his browser spaceflight game Starwright, with n-body gravity added.' }),
      el('p', { text: 'Your runs are saved only in this browser. Nothing is sent anywhere.' }),
      el('p', null, 'Source and feedback: ', dkLink('github.com/jsmith0475/ex-uno-games', DK_REPO), '. The Ex Uno universe: ', dkLink('ex-uno.com', DK_EXUNO), '.'),
      el('p', { class: 'k-dim dk-small', text: DK_FICTION }));
  }

  function toMenu() { if (ui.flight) return; title(); }

  // Starting a run from the menu or from the practice run. A run in progress is saved on this browser and a new one
  // replaces it, so ask first: forty minutes of decisions should not vanish on one tap.
  function startRun(seed) {
    const saved = dkReadSave();
    if (!saved) { newRun(seed); return; }
    const back = ui.dialog === 'title' || !ui.tut ? () => title() : () => { closeDialog(); ui.sig = ''; render(true); };
    openDialog('confirm', el('div', { class: 'k-panel dk-dialog dk-confirm', attrs: { role: 'alertdialog', 'aria-modal': 'true', 'aria-label': 'Start a new run?' } },
      el('div', { class: 'k-panel-head' }, el('h2', { text: 'Start a new run?' })),
      el('div', { class: 'dk-dialog-body' },
        el('p', { text: `You have a run in progress, at ${fmtDate(saved.t).replace(/^0/, '')}. A new run replaces it, and it cannot be brought back.` })),
      el('div', { class: 'dk-dialog-actions' },
        el('button', { class: 'k-btn primary', type: 'button', data: { action: 'confirm-keep' }, on: { click: back } }, 'Keep my run'),
        el('button', { class: 'k-btn', type: 'button', data: { action: 'confirm-new' }, on: { click: () => newRun(seed) } }, 'Start a new run'))));
  }

  function cardDialog() {
    const c = ui.d.card;
    snd.play('alert');
    openDialog('card', el('div', { class: 'k-panel dk-dialog dk-event', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': c.title } },
      el('div', { class: 'k-panel-head' }, el('h2', { text: c.title })),
      el('div', { class: 'dk-dialog-body' }, el('p', { text: c.text })),
      el('div', { class: 'dk-options' }, ...c.options.map(o => el('button', { class: 'k-btn dk-option', type: 'button', data: { action: 'card-option', option: o.id },
        on: { click: () => {
          answerCard(ui.d, o.id);
          if (c.kind === 'approach' && o.id === 'fly') { openFlight(c); return; }
          closeDialog(); setSpeed(ui.resume || 1); save(); render(true);
        } } },
        el('span', { class: 'dk-option-label', text: o.label }), el('span', { class: 'dk-option-note', text: o.note }))))));
  }

  // The optional flying moment: the card stays open on the desk (the clock held) until the approach is resolved.
  function openFlight(c) {
    const dep = ui.d.departures.find(x => x.id === c.depId);
    const done = result => {
      resolveApproach(ui.d, dep.id, result);
      closeDialog(); setSpeed(ui.resume || 1); save(); render(true);
    };
    const v = flView({ title: c.title, altKm: dep.approach.altKm, u: dep.approach.u, onDone: done, onGuidance: () => done({ outcome: 'guidance' }) });
    closeDialog();
    openDialog('flight', v.node);
    ui.flight = v; v.start();
  }

  function endDialog() {
    const R = deskReport(ui.d);
    const ep = deskEpilogue(ui.d);
    const demo = !!ui.demo;
    snd.room(false); snd.play('end', { tone: ep.tone });
    const names = (list, cls) => list.length ? el('p', { class: 'dk-names ' + (cls || '') }, list.map(p => `${fullName(p)} (${p.age})`).join(', ')) : el('p', { class: 'k-dim', text: 'None.' });
    const left = [...R.denied, ...R.expired, ...R.refused];
    const backs = R.cameBack.length ? [el('h3', { class: 'k-label', text: 'What came back' }),
      el('ul', { class: 'dk-cameback' }, ...R.cameBack.map(n => el('li', { class: 'dk-small', text: n })))] : [];
    const needs = el('ul', { class: 'dk-needs' }, ...R.needs.map(n => el('li', { class: 'dk-need', data: { met: n.have >= n.want ? 'yes' : 'no' } },
      el('span', { class: 'k-label', text: n.name }),
      el('span', { class: 'dk-need-track' }, el('span', { class: 'dk-need-fill', style: { width: Math.min(100, 100 * n.have / n.want) + '%' } })),
      el('span', { class: 'k-value', text: `${n.have} / ${n.want}` }))));
    openDialog('end', el('div', { class: 'k-panel dk-dialog dk-end', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'After the Cataclysm' } },
      el('div', { class: 'k-panel-head' }, el('h2', { text: R.reason === 'overrun' ? `Kourou overrun // ${fmtDate(R.date)}` : 'The Second Great Cataclysm // 10 Aug 2097' })),
      el('div', { class: 'dk-dialog-body dk-scroll' },
        demo ? el('p', { class: 'dk-demo-note', text: 'Demo tour: a stand-in officer played this run. Nothing was saved, and yours will go another way.' }) : null,
        el('section', { class: 'dk-epilogue', data: { tone: ep.tone }, attrs: { 'aria-label': 'Epilogue' } },
          el('span', { class: 'k-label dk-epilogue-label', text: ep.label }),
          el('p', { class: 'dk-epilogue-text', text: ep.text })),
        el('p', { class: 'dk-end-big' }, el('span', { class: 'k-value dk-ok', text: String(R.saved.length) }), ' reached the fleet from your desk. ',
          el('span', { class: 'k-value dk-alert', text: String(left.length + R.stranded.length + R.taken.length) }), ' did not: turned away, never answered, or never given a seat.'),
        el('p', { class: 'k-dim', text: `${R.cases} cases crossed the desk. ${R.lifts} ${R.lifts === 1 ? 'lift' : 'lifts'} flew from Kourou with ${R.seatsFlown} review ${R.seatsFlown === 1 ? 'seat' : 'seats'}. ${R.split === 1 ? 'One household was' : `${R.split} households were`} split.` +
          (R.flown ? ` You flew ${R.flown} approach${R.flown === 1 ? '' : 'es'} by hand and docked ${R.flownDocked === R.flown ? (R.flown === 1 ? 'it' : 'all of them') : R.flownDocked}.` : '') }),
        el('h3', { class: 'k-label', text: 'What the fleet asked you to find' }), needs,
        el('h3', { class: 'k-label', text: 'Reached the fleet' }), names(R.saved, 'dk-saved'),
        R.lost.length || R.died.length ? el('h3', { class: 'k-label', text: 'Lost on the way, or died aboard' }) : null,
        R.lost.length || R.died.length ? names([...R.lost, ...R.died], 'dk-lost') : null,
        el('h3', { class: 'k-label', text: 'Approved, but no seat came' }), names(R.stranded),
        el('h3', { class: 'k-label', text: 'Turned away' }), names(left),
        R.taken.length ? el('h3', { class: 'k-label', text: 'Taken by the Navy' }) : null,
        R.taken.length ? names(R.taken, 'dk-lost') : null,
        ...backs,
        R.notes.length ? el('h3', { class: 'k-label', text: 'In the record' }) : null,
        ...R.notes.map(n => el('p', { class: 'dk-small', text: n })),
        el('p', { class: 'k-dim dk-small', text: DK_FICTION })),
      el('div', { class: 'dk-dialog-actions' },
        el('button', { class: 'k-btn', type: 'button', data: { action: 'end-menu' }, on: { click: () => title() } }, 'Main menu'),
        demo ? el('button', { class: 'k-btn primary', type: 'button', data: { action: 'demo-play' }, on: { click: () => { const first = !dkTutored(); demoStop(); if (first) practice(); else startRun(); } } }, 'Play it yourself')
          : el('button', { class: 'k-btn primary', type: 'button', data: { action: 'new-run' }, on: { click: () => newRun() } }, 'Another run'))));
  }

  // ---------------------------------------------------------------- the demo tour (desk/ui/demo.js)
  // A throw-away desk in memory, driven by DEMO_STEPS on real time. save() and the end of the run do nothing to
  // this browser's storage while ui.demo is set, and stopping the tour drops the desk, so a later save cannot hold it.
  function demoStart() {
    const fast = q.get('fast') === '1' ? 8 : 1;
    ui.demo = { i: 0, entered: -1, t: 0, mark: {}, rate: 0, lapse: false, acts: [], shown: '', fast };
    ui.d = newDesk({ seed: Number(q.get('seed')) || DEMO_SEED, provider }); ui.open = null; ui.tut = null; ui.snap = null;
    root.dataset.demo = 'yes'; root.dataset.practice = 'no';
    snd.unlock(); snd.room(true);
    closeDialog(); freshPanels(); setTab('desk'); setSpeed(0);
    coachLabel.textContent = 'Demo tour'; coach.hidden = false; coach.dataset.step = 'demo';
    clear(coachBtns).append(el('button', { class: 'k-btn', type: 'button', data: { action: 'demo-stop' }, on: { click: () => title() } }, 'Stop the demo'));
    render(true);
  }
  function demoStop() {
    if (!ui.demo) return;
    ui.demo = null; ui.d = null; ui.open = null; ui.snap = null;
    root.dataset.demo = 'no'; coach.hidden = true; snd.room(false);
  }
  function demoCtx() {
    const D = ui.demo;
    return { d: ui.d, mark: D.mark, phone: !matchMedia('(min-width: 1000px)').matches,
      open: id => { ui.open = id; render(true); },
      setTab: id => { if (root.dataset.tab !== id) setTab(id); },
      run: rate => { D.rate = rate; },
      lapse: on => { D.lapse = on; },
      // Show the button being pressed, then do what it does (after a short wait, or the wait given in seconds).
      press: (what, wait = 0.9) => D.acts.push({ at: D.t + wait, what, lit: false }) };
  }
  function demoButton(what) {
    return card.querySelector(what === 'check' ? '[data-action="check"]' : `[data-action="choose"][data-option="${what}"]`);
  }
  // Cards never stop the tour, and cases the tour does not decide by hand are answered by the stand-in officer.
  function demoAuto(decideAll) {
    const d = ui.d, D = ui.demo;
    for (let g = 0; g < 8 && d.card && !d.ended; g++) answerCard(d, demoAnswer(d.card));
    if (decideAll) for (const x of pending(d)) decide(d, x.id, demoPick(d, x));
    else for (const x of pending(d)) if (x.id !== D.mark.plain && x.id !== D.mark.hiding && d.t - x.arrive > MIN_PER_DAY) decide(d, x.id, demoPick(d, x));
  }
  function demoTick(dt) {
    const D = ui.demo, d = ui.d;
    if (ui.dialog) return;                       // the end report is up: the tour is over
    const step0 = DEMO_STEPS[D.i];
    D.t += dt * D.fast;
    if (D.entered !== D.i) { D.entered = D.i; D.t = 0; D.acts = []; D.rate = 0; if (step0.enter) step0.enter(demoCtx()); }
    for (const a of D.acts) {
      if (a.done) continue;
      const b = demoButton(a.what);
      if (!a.lit && D.t >= a.at - 0.9) { a.lit = true; if (b) { b.scrollIntoView({ block: 'nearest' }); b.dataset.demoPress = 'yes'; } }
      if (D.t >= a.at) { a.done = true; if (b) { if (a.what === 'check') check(); else choose(a.what); } }
    }
    const rate = D.lapse ? DEMO_LAPSE_MIN : D.rate;
    if (rate && !d.ended) {
      let left = rate * dt * D.fast;
      for (let g = 0; g < 400 && left > 0 && !d.ended; g++) {
        const chunk = Math.min(left, D.lapse ? 360 : 120); left -= chunk;
        const r = advance(d, provider, chunk);
        demoAuto(D.lapse);
        if (r.stopped === 'end') { D.i = DEMO_STEPS.length - 1; D.entered = D.i; coach.hidden = true; afterAdvance(r); render(true); return; }
      }
    }
    if (D.i < DEMO_STEPS.length - 1 && (D.t >= step0.secs || (step0.done && step0.done(demoCtx())))) D.i++;
    const step = DEMO_STEPS[D.i], text = step.text(demoCtx());
    if (D.shown !== step.id + text) { D.shown = step.id + text; coach.dataset.demoStep = step.id; coachText.textContent = text; }
  }

  // ---------------------------------------------------------------- run control
  function newRun(seed) {
    const s = seed != null ? seed : (Number(q.get('seed')) || (Date.now() % 100000));
    ui.d = newDesk({ seed: s, provider }); ui.open = null; ui.tut = null; ui.snap = null;
    snd.unlock(); begin();
  }
  function dkTutored() { try { return dkReadHistory().length > 0 || !!localStorage.getItem(DK_TUTORED_KEY); } catch (e) { return false; } }
  function practiced() { try { localStorage.setItem(DK_TUTORED_KEY, '1'); } catch (e) { /* private mode */ } }
  function practice() {
    if (root.dataset.tab !== 'desk') { root.dataset.tab = 'desk'; for (const b of tabs) b.setAttribute('aria-pressed', b.dataset.tab === 'desk' ? 'true' : 'false'); }
    ui.d = newDesk({ seed: 1, provider, tutorial: true }); ui.open = null; ui.snap = null;
    snd.unlock(); snd.room(true);
    ui.tut = { i: 0, entered: -1, cases: {}, mark: {}, shown: '' };
    closeDialog(); freshPanels(); setSpeed(0); render(true);
  }
  function tutCtx() {
    return { d: ui.d, cases: ui.tut.cases, mark: ui.tut.mark, tab: root.dataset.tab, speed: ui.speed, phone: !matchMedia('(min-width: 1000px)').matches,
      add: (id, force) => { const x = addCase(ui.d, force); ui.tut.cases[id] = x.id; ui.open = x.id; ui.sig = ''; return x; },
      raiseCard: () => { raiseCard(ui.d); ui.resume = ui.speed || ui.resume; setSpeed(0); cardDialog(); } };
  }
  function tutNext() { ui.tut.i = Math.min(TUT_STEPS.length - 1, ui.tut.i + 1); tutTick(); }
  function tutTick() {
    if (ui.demo) return;
    const T = ui.tut;
    coachLabel.textContent = 'Practice run';
    coach.hidden = !T; root.dataset.practice = T ? 'yes' : 'no';
    if (!T) return;
    for (let guard = 0; guard < TUT_STEPS.length; guard++) {
      const step = TUT_STEPS[T.i];
      if (T.entered !== T.i) { T.entered = T.i; if (step.enter) step.enter(tutCtx()); }
      if (step.done && step.done(tutCtx()) && T.i < TUT_STEPS.length - 1) { T.i++; continue; }
      break;
    }
    const step = TUT_STEPS[T.i];
    const text = step.text(tutCtx());
    const key = step.id + '|' + text;
    if (T.shown === key) return;
    T.shown = key;
    coach.dataset.step = step.id;
    coachText.textContent = text;
    const btns = [];
    if (step.id === 'end') {
      practiced();
      btns.push(el('button', { class: 'k-btn primary', type: 'button', data: { action: 'practice-done' }, on: { click: () => startRun() } }, 'Start a real run'));
    } else {
      const label = typeof step.button === 'function' ? step.button(tutCtx()) : step.button;
      if (label) btns.push(el('button', { class: 'k-btn primary', type: 'button', data: { action: 'coach-next' }, on: { click: tutNext } }, label));
      btns.push(el('button', { class: 'k-btn', type: 'button', data: { action: 'practice-skip' }, on: { click: () => { practiced(); startRun(); } } }, 'Skip practice'));
    }
    clear(coachBtns).append(...btns);
  }
  // A different desk is on the page (a new run, a continued one, the practice run): forget what the panels drew.
  function freshPanels() { clear(tray); for (const n of [card, lineBody, logBody]) delete n.dataset.key; ui.sig = ''; }
  function begin() { closeDialog(); freshPanels(); if (root.dataset.tab !== 'desk') setTab('desk'); setSpeed(1); save(); snd.room(!ui.d.ended); render(true); if (ui.d.ended) endDialog(); else if (ui.d.card) cardDialog(); }
  function setSpeed(i) {
    ui.speed = i; if (i) ui.resume = i;
    head.dataset.speed = i;
    for (const b of speedBtns) b.setAttribute('aria-pressed', Number(b.dataset.speed) === i ? 'true' : 'false');
  }
  function save() { if (!ui.d || ui.d.tutorial || ui.demo) return; try { localStorage.setItem(DK_SAVE_KEY, JSON.stringify(ui.d)); ui.lastSave = performance.now(); } catch (e) { /* private mode */ } }
  function afterAdvance(r) {
    if (r.stopped === 'card' && ui.demo) demoAuto(false);
    else if (r.stopped === 'card') { ui.resume = ui.speed || ui.resume; setSpeed(0); cardDialog(); }
    if (r.stopped === 'end') {
      setSpeed(0);
      if (!ui.demo) { try { localStorage.removeItem(DK_SAVE_KEY); } catch (e) { /* ignore */ } recordRun(); }
      endDialog();
    }
  }
  // A finished run (not practice) goes on this browser's short history of past runs.
  function recordRun() {
    const entry = hsEntry(ui.d, deskEpilogue(ui.d), new Date().toISOString());
    if (!entry) return;
    try { localStorage.setItem(HS_KEY, JSON.stringify(hsAdd(dkReadHistory(), entry))); } catch (e) { /* private mode */ }
  }
  function skip(minutes) { const r = advance(ui.d, provider, minutes); afterAdvance(r); render(true); return r; }

  function choose(optionId) {
    const dos = currentCase(); if (!dos) return;
    decide(ui.d, dos.id, optionId);
    const opt = dos.options.find(o => o.id === optionId);
    ui.open = null; save(); render(true);
    snd.play(dos.noSeat ? 'file' : opt.take.length ? 'approve' : 'deny');
    stamp(dos.noSeat ? 'FILED' : opt.take.length ? 'APPROVED' : 'DENIED', dos.noSeat ? 'info' : opt.take.length ? 'ok' : 'alert');
  }
  function check() {
    const dos = currentCase(); if (!dos || dos.checked) return;
    checkRecord(ui.d, provider, dos.id);
    const r = { stopped: ui.d.ended ? 'end' : ui.d.card ? 'card' : null };
    afterAdvance(r); save(); render(true);
  }
  function stamp(word, tone) {
    const s = el('div', { class: 'dk-stamp', data: { tone }, attrs: { 'aria-hidden': 'true' } }, word);
    deskP.appendChild(s); setTimeout(() => s.remove(), 650);
  }

  // ---------------------------------------------------------------- rendering
  function currentCase() {
    const list = pending(ui.d);
    let dos = list.find(x => x.id === ui.open);
    if (!dos) { dos = list[0] || null; ui.open = dos && dos.id; }
    return dos;
  }
  function stepCase(dir) {
    const list = pending(ui.d); if (!list.length) return;
    const i = list.findIndex(x => x.id === ui.open);
    ui.open = list[(i + dir + list.length) % list.length].id; render(true);
  }

  function render(force) {
    const d = ui.d; if (!d) return;
    tutTick();
    clock.textContent = fmtDateTime(d.t) + ' UTC';
    const left = Math.max(0, GAME_END - d.t);
    days.textContent = `T− ${Math.floor(left / MIN_PER_DAY)} d ${String(Math.floor((left % MIN_PER_DAY) / 60)).padStart(2, '0')} h`;
    const fates = Object.values(d.people).reduce((m, p) => (m[p.fate] = (m[p.fate] || 0) + 1, m), {});
    [`Saved ${fates.saved || 0}`, `In line ${d.queue.length}`, `Turned away ${(fates.denied || 0) + (fates.expired || 0)}`]
      .forEach((text, i) => { if (tallyParts[i].textContent !== text) tallyParts[i].textContent = text; });
    const dep = nextDeparture(d);
    clear(stripLift).append(dep
      ? el('div', { class: 'dk-lift' },
        el('span', { class: 'k-label', text: 'Next lift' }),
        el('span', { class: 'dk-lift-main' }, el('span', { class: 'k-value dk-accent', text: dep.craftId }), ` → ${dkShipName(d, dep.shipId)}`),
        el('span', { class: 'dk-lift-sub' }, el('span', { class: 'k-value', text: `in ${fmtDur(dep.launch - d.t)}` }), ' · ',
          el('span', { class: 'k-value dk-seats', data: { seats: seatsOf(dep) }, text: `${seatsOf(dep)} seat${seatsOf(dep) === 1 ? '' : 's'}` }),
          dep.escort ? '' : el('span', { class: 'k-chip', data: { tone: 'alert' }, text: 'No escort' })))
      : el('div', { class: 'dk-lift' }, el('span', { class: 'k-label', text: 'Next lift' }),
        el('span', { class: 'dk-lift-main k-dim', text: dkNoLift(d) })));
    const ex = Math.min(100, d.exposure);
    expoBar.style.width = ex + '%'; expoText.textContent = String(Math.round(ex));
    strip.dataset.exposure = ex >= DESK_RULES.exposureWarn ? 'high' : ex >= 40 ? 'mid' : 'low';

    const sig = [d.dossiers.length, pending(d).map(x => x.id + (x.checked ? 'c' : '')).join(','), ui.open, d.queue.length,
      d.departures.length, d.departures.filter(x => x.status !== 'scheduled').length, d.log.length, Math.floor(d.t / 120), root.dataset.tab].join('|');
    if (!force && sig === ui.sig) return;
    ui.sig = sig;
    // Sound for what changed: lifts leaving with your people, lifts lost, alerts in the log.
    const ch = sndDiff(ui.snap, d); ui.snap = ch.snap;
    if (!(ui.demo && ui.demo.lapse)) for (const cue of ch.cues) snd.play(cue);
    renderDesk(); renderLine(); renderLog();
  }

  // The desk is redrawn only when what it shows changes (another case opened, a record checked, a case arriving
  // or leaving). While the clock runs, only the time left on each case is updated in place, so the open case does
  // not flash and a tap that is under way always lands on the button it started on.
  function renderDesk() {
    const d = ui.d, list = pending(d), dos = currentCase();
    deskP.querySelector('.dk-count').textContent = `${list.length} open`;
    const fracOf = x => Math.max(0, Math.min(1, (x.expires - d.t) / DESK_RULES.expireMin));
    // Tabs are kept by case id, so a case arriving or leaving does not replace the others under a finger.
    const have = new Map([...tray.children].map(b => [b.dataset.id, b]));
    const want = list.map(x => have.get(x.id) || el('button', { class: 'dk-tray-tab', type: 'button', data: { action: 'open-case', id: x.id },
      attrs: { role: 'tab' }, on: { click: () => { ui.open = x.id; render(true); } } },
      el('span', { class: 'dk-tray-name', text: x.people.length ? x.people[0].family : 'Letter' }),
      el('span', { class: 'dk-tray-time' }, el('span', { class: 'dk-tray-fill' }))));
    for (const b of [...tray.children]) if (!want.includes(b)) b.remove();
    want.forEach((b, i) => { if (tray.children[i] !== b) tray.insertBefore(b, tray.children[i] || null); });
    list.forEach((x, i) => {
      const b = tray.children[i], frac = fracOf(x);
      b.dataset.urgent = frac < 0.3 ? 'yes' : 'no';
      b.setAttribute('aria-selected', x.id === (dos && dos.id) ? 'true' : 'false');
      b.querySelector('.dk-tray-fill').style.width = (frac * 100) + '%';
    });
    const cardKey = dos ? `${d.tutorial ? 'practice' : d.seed}|${dos.id}|${dos.ref}|${dos.checked ? 'c' : ''}` : `empty|${d.ended ? 'x' : ''}|${d.queue.length}`;
    if (card.dataset.key === cardKey && card.firstChild) {
      if (dos) dkDue(card.querySelector('.dk-due'), d, dos);
      return;
    }
    card.dataset.key = cardKey;
    clear(card); card.scrollTop = 0;
    if (!dos) {
      card.append(el('div', { class: 'dk-empty' }, el('p', { text: d.ended ? 'The desk is closed.' : 'The desk is clear. The next case is on its way.' }),
        d.ended ? null : el('p', { class: 'k-dim', text: `${d.queue.length} approved ${d.queue.length === 1 ? 'person waits' : 'people wait'} for a seat.` })));
      return;
    }
    const people = dos.people.map(p => el('li', { class: 'dk-person', data: { fraud: p.tags.length === 0 && dos.checked && dos.hidden && dos.hidden.kind === 'fraud' && p.principal ? 'yes' : 'no' } },
      personBadge(p),
      el('div', { class: 'dk-person-text' },
        el('span', { class: 'dk-person-name', text: `${p.given} ${p.family}` }),
        el('span', { class: 'k-dim dk-person-role', text: `${p.age} · ${p.role}` })),
      el('span', { class: 'dk-tags' }, ...[...new Set(p.tags)].map(tag => el('span', { class: 'k-chip dk-tag', data: { tag }, text: DESK_TAGS.find(x => x.id === tag).name })))));
    const options = dos.options.map(o => el('button', { class: 'k-btn dk-option', type: 'button', data: { action: 'choose', option: o.id, kind: dos.noSeat ? 'file' : o.take.length ? 'approve' : 'deny' },
      on: { click: () => choose(o.id) } },
      el('span', { class: 'dk-option-label', text: o.label }), el('span', { class: 'dk-option-note', text: o.note })));
    card.append(el('article', { class: 'k-framed dk-dossier', data: { id: dos.id, arc: dos.arc, followup: dos.followup ? 'yes' : 'no' } },
      el('header', { class: 'dk-dossier-head' },
        el('div', null, el('span', { class: 'k-label', text: dos.noSeat ? 'Correspondence' : 'Citizen dossier' }), el('span', { class: 'k-value dk-ref', text: dos.ref })),
        el('span', { class: 'k-chip', data: { tone: dos.list === 'A' || dos.list === 'B' || dos.list === 'C' ? 'info' : 'warn' }, text: /^[ABC]$/.test(dos.list) ? 'List ' + dos.list : dos.list }),
        dkDue(el('span', { class: 'k-value dk-due' }), d, dos)),
      dos.aboutRef && dos.followup ? el('p', { class: 'k-dim dk-small dk-about', text: `Comes back from ${dos.aboutRef}, which you decided.` }) : null,
      people.length ? el('ul', { class: 'dk-people' }, ...people) : null,
      el('p', { class: 'dk-text', text: dos.text }),
      dos.flags.length ? el('div', { class: 'dk-flags' }, ...dos.flags.map(f => el('span', { class: 'k-chip', data: { tone: 'warn' }, text: f }))) : null,
      dos.checked
        ? el('div', { class: 'dk-check', data: { found: dos.hidden ? 'yes' : 'no' } }, el('span', { class: 'k-label', text: 'Record check' }), el('p', { text: dos.checkText }))
        : (dos.noSeat ? null : el('button', { class: 'k-btn dk-check-btn', type: 'button', data: { action: 'check' }, on: { click: check } }, `Check the record (${DESK_RULES.checkMin / 60} h of the clock)`)),
      el('div', { class: 'dk-options' }, ...options)));
  }

  function renderLine() {
    const d = ui.d;
    const sched = d.departures.filter(x => x.status === 'scheduled').sort((a, b) => a.launch - b.launch);
    const recent = d.departures.filter(x => x.status !== 'scheduled' && x.status !== 'scrubbed').slice(-4).reverse();
    const line = d.queue.map(id => d.people[id]);
    const key = [d.tutorial ? 'practice' : d.seed, d.queue.join(','), ...d.departures.slice(-12).map(x => `${x.id}${x.status}${seatsOf(x)}${x.escort ? '' : 'n'}${x.aboard.length}`)].join('|');
    if (lineBody.dataset.key === key) return;
    lineBody.dataset.key = key;
    let k = 0;
    const assign = sched.map(dep => { const n = seatsOf(dep); const who = line.slice(k, k + n); k += n; return [dep, who]; });
    clear(lineBody).append(
      el('h3', { class: 'k-label', text: 'Scheduled' }),
      ...(sched.length ? assign.map(([dep, who]) => dkLiftRow(d, dep, who)) : [el('p', { class: 'k-dim', text: 'No lift scheduled.' })]),
      el('h3', { class: 'k-label', text: `Still waiting for a seat (${Math.max(0, line.length - k)})` }),
      line.length > k ? el('ol', { class: 'dk-waiting' }, ...line.slice(k).map(p => el('li', { text: `${fullName(p)} (${p.age})` }))) : el('p', { class: 'k-dim', text: 'Nobody.' }),
      el('h3', { class: 'k-label', text: 'Recent lifts' }),
      ...(recent.length ? recent.map(dep => dkLiftRow(d, dep, dep.aboard.map(id => d.people[id]))) : [el('p', { class: 'k-dim', text: 'None yet.' })]),
      el('p', { class: 'k-dim dk-small', text: `How seats are worked out: each lift flies in a computed window from Kourou to a fleet ship's orbit. The window needs a certain delta-v, and whatever the lifter has left over buys review seats, one for every ${DESK_RULES.dvPerSeat} m/s, at most ${DESK_RULES.maxSeats}. ${provider.label}` }));
  }

  function renderLog() {
    const d = ui.d, last = d.log[d.log.length - 1];
    const key = `${d.tutorial ? 'practice' : d.seed}|${d.log.length}|${last ? last.t : ''}`;
    if (logBody.dataset.key === key) return;
    logBody.dataset.key = key;
    clear(logBody).append(...d.log.slice(-80).reverse().map(e => el('li', { class: 'dk-log-row', data: { tone: e.tone } },
      el('span', { class: 'k-value k-dim dk-log-t', text: fmtDate(e.t) }), el('span', { text: e.text }))));
  }

  // ---------------------------------------------------------------- loop and input
  function frame(now) {
    const dt = Math.min(0.25, (now - (ui.last || now)) / 1000); ui.last = now;
    if (ui.demo && ui.d && !document.hidden) demoTick(dt);
    else if (ui.d && !ui.dialog && ui.speed && !document.hidden) {
      ui.acc += dt * DK_SPEEDS[ui.speed];
      if (ui.acc >= 5) { const m = ui.acc; ui.acc = 0; afterAdvance(advance(ui.d, provider, m)); }
      if (now - ui.lastSave > 5000) save();
    }
    render(false);
    requestAnimationFrame(frame);
  }
  document.addEventListener('keydown', e => {
    if (ui.demo) { if (e.key === 'Escape') title(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || !ui.d || ui.dialog) return;
    if (e.key === ' ') {
      // Space is the clock. A button that still has focus from the last tap must not be pressed by the same key.
      e.preventDefault(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      setSpeed(ui.speed ? 0 : ui.resume || 1);
    }
    else if (e.key === '1' || e.key === '2') setSpeed(Number(e.key));
    else if (e.key === 'ArrowRight') stepCase(1);
    else if (e.key === 'ArrowLeft') stepCase(-1);
    else if (e.key === 'c' || e.key === 'C') check();
  });
  root.addEventListener('mouseup', e => {
    if (ui.dialog || !ui.d || ui.demo) return;
    if (e.button === 3) { e.preventDefault(); stepCase(-1); } else if (e.button === 4) { e.preventDefault(); stepCase(1); }
  });

  const api = {
    desk: () => ui.d,
    demo: () => (ui.demo ? { step: DEMO_STEPS[ui.demo.i].id, t: ui.demo.t, lapse: ui.demo.lapse } : null),
    state: () => ({ demo: ui.demo ? DEMO_STEPS[ui.demo.i].id : null, tut: ui.tut ? TUT_STEPS[ui.tut.i].id : null, t: ui.d && ui.d.t, speed: ui.speed, dialog: ui.dialog, open: ui.open, pending: ui.d ? pending(ui.d).length : 0,
      queue: ui.d ? ui.d.queue.length : 0, ended: ui.d && ui.d.ended, card: ui.d && ui.d.card && ui.d.card.kind,
      followups: ui.d && ui.d.followups ? ui.d.followups.filter(f => f.result === 'fired').length : 0,
      flight: ui.flight ? ui.flight.state() : null }),
    setSpeed, skip, choose, check, newRun, practice, title, whatsNew, demoStart, open: id => { ui.open = id; render(true); },
    // Test hooks: bring the next lift in with an approach card (other cards answered with their first choice).
    forceApproach(kind = 'final') {
      const d = ui.d;
      for (let g = 0; g < 2000 && !d.ended && !(d.card && d.card.kind === 'approach'); g++) {
        if (d.card) { answerCard(d, d.card.options[0].id); continue; }
        const dep = d.departures.find(x => x.status === 'flying' && !x.approach && !x.lost);
        if (dep) flOffer(d, dep, kind);
        advance(d, provider, 60);
      }
      closeDialog(); render(true);
      if (d.card) { ui.resume = ui.speed || ui.resume; setSpeed(0); cardDialog(); }
      return d.card ? d.card.kind : null;
    },
    flight: () => ui.flight ? ui.flight.state() : null,
    sound: () => snd.state(),
    history: () => dkReadHistory(),
    flyAuto: fast => { if (ui.flight) ui.flight.auto(fast); },
  };
  window.__desk = api;
  startup();
  requestAnimationFrame(frame);
  return api;
}

// The time left to answer a case, written into its label (kept up to date in place while the clock runs).
function dkDue(node, d, dos) {
  const due = dos.expires - d.t;
  const text = d.tutorial ? 'practice: no time limit' : `answer in ${fmtDur(due)}`;
  if (node.textContent !== text) node.textContent = text;
  node.dataset.urgent = !d.tutorial && due < 1.5 * MIN_PER_DAY ? 'yes' : 'no';
  return node;
}

function dkNoLift(d) {
  if (d.ended) return 'No more lifts';
  if (d.site.closedUntil > d.t) return `Site closed until ${fmtDateTime(d.site.closedUntil)}`;
  const back = d.craft.filter(c => c.status !== 'lost').map(c => c.status === 'flying' ? Infinity : c.readyAt).sort((a, b) => a - b)[0];
  if (back > d.t && back < Infinity) return `Lifter on turn-round until ${fmtDateTime(back)}`;
  if (d.craft.some(c => c.status === 'flying')) return 'Lifter in flight';
  return d.ships.some(s => !s.gone) ? 'Looking for a window' : 'The fleet has gone';
}

function dkShipName(d, id) { const s = d.ships.find(x => x.id === id); return s ? s.name : id; }

function dkLiftRow(d, dep, who) {
  const cls = CRAFT_CLASSES[dep.cls];
  const ship = d.ships.find(s => s.id === dep.shipId);
  const extra = [dep.bonus > 0 ? `+${dep.bonus} favour` : dep.bonus < 0 ? `−${-dep.bonus} ORC` : null, dep.req ? `−${dep.req} Navy` : null].filter(Boolean).join(', ');
  return el('div', { class: 'dk-liftrow', data: { status: dep.status } },
    el('div', { class: 'dk-liftrow-head' },
      el('span', { class: 'k-value dk-accent', text: dep.id }),
      el('span', { text: `${dep.craftId} → ${ship.name}` }),
      el('span', { class: 'k-chip', data: { tone: dep.status === 'lost' ? 'alert' : dep.status === 'docked' ? 'ok' : 'info' },
        text: { scheduled: 'Scheduled', flying: 'Flying', docked: 'Docked', lost: 'Lost' }[dep.status] })),
    el('div', { class: 'k-dim dk-small' }, `${fmtDateTime(dep.launch)} · ${ship.orbitName} (${ship.orbit.altKm} km, ${ship.orbit.incDeg}°) · needs ${dkFmtInt(dep.dv)} of ${dkFmtInt(cls.dvMax)} m/s → ${dep.seats} seat${dep.seats === 1 ? "" : "s"}` + (extra ? ` (${extra})` : '') + (dep.escort ? '' : ' · no escort')),
    who.length ? el('div', { class: 'dk-small', text: who.map(p => fullName(p)).join(', ') }) : el('div', { class: 'k-dim dk-small', text: dep.status === 'scheduled' ? 'Nobody in line for these seats yet.' : 'None of your people aboard.' }));
}

function dkReadHistory() { try { return hsParse(localStorage.getItem(HS_KEY)); } catch (e) { return []; } }

// Past runs on this browser, for the title menu: newest first, the latest three in view and the rest folded away.
function dkPastRuns(list, replay) {
  if (!list.length) return null;
  const row = h => el('li', { class: 'dk-run', data: { tone: h.tone, seed: h.seed } },
    el('div', { class: 'dk-run-text' },
      el('span', { class: 'dk-run-tone', text: h.label || h.tone }),
      el('span', { class: 'dk-small', text: `Saved ${h.saved} of ${h.seats} seats · needs met ${h.needsMet}/${h.needsTotal}` + (h.reason === 'overrun' ? ' · overrun' : '') }),
      el('span', { class: 'k-dim dk-small', text: `${dkFmtDay(h.at)} · seed ${h.seed}` })),
    el('button', { class: 'k-btn dk-run-replay', type: 'button', data: { action: 'replay', seed: h.seed },
      attrs: { 'aria-label': `Replay seed ${h.seed}` }, on: { click: () => replay(h.seed) } }, 'Replay'));
  const more = list.slice(3);
  return el('section', { class: 'dk-runs', attrs: { 'aria-label': 'Past runs' } },
    el('h3', { class: 'k-label', text: `Past runs on this browser (${list.length})` }),
    el('ul', { class: 'dk-runs-list' }, ...list.slice(0, 3).map(row)),
    more.length ? el('details', { class: 'dk-runs-more' }, el('summary', { text: `${more.length} older` }), el('ul', { class: 'dk-runs-list' }, ...more.map(row))) : null,
    el('p', { class: 'k-dim dk-small', text: 'Replay starts that seed again from 2 January. Your choices will take it somewhere new.' }));
}
function dkFmtDay(iso) {
  const t = new Date(iso);
  return isNaN(t) ? '' : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function dkReadSave() {
  try { const s = localStorage.getItem(DK_SAVE_KEY); if (!s) return null; const d = loadDesk(s); return d.ended ? null : d; } catch (e) { return null; }
}
