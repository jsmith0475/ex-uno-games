// Ex Uno: The Noah Protocol — start-up, screens, keys and the frame loop.
// Address options (for showing and checking the game): ?auto=1 the crew flies everything; ?q=low a lighter picture;
// ?demo=1 start in demo mode (?demo=0 never start it from an idle title);
// ?start=flight skip the title and briefing (with &m=<mission id>, and &flags=name:value,... for what was decided before); ?warp=N start with the clock running faster; ?seed=N.
import { View } from './render/view.js';
import { Hud } from './ui/hud.js';
import { Sound } from './ui/audio.js';
import { Mission } from './sim/mission.js';
import { MISSIONS, ACTS, newCampaign, storyFor, record, nextMission, introOf, daysLeft, load, save, kept, keep, recall, dropKept, KEPT_MAX } from './story/campaign.js';
import { historyHtml, scienceHtml, aboutHtml, fleetHtml, FLEET, liveNumbers, liveHtml } from './ui/pages.js';
import { RELEASES, SEEN_KEY, unseenReleases, shouldShowWhatsNew, markWhatsNewSeen, whatsNewHtml } from './ui/whatsnew.js';
import { INTROS, introFor } from './story/intros.js';
import { SKIRMISHES } from './story/skirmish.js';
import { drawMap } from './ui/map.js';
import { iceLat, lightsAt } from './story/freeze.js';
import { CAST } from './story/cast.js';
import { ending } from './story/ending.js';
import { DT } from './sim/world.js';
import { qRot, norm } from './physics/vec.js';

const Q = new URLSearchParams(location.search);
const opt = { pick: Number(Q.get('pick')) || 0, mission: Q.get('m'), auto: Q.get('auto') === '1', quality: Q.get('q') === 'low' ? 'low' : 'high', start: Q.get('start'), warp: Number(Q.get('warp')) || 1, seed: Number(Q.get('seed')) || 7, introVideo: Q.get('introvid') !== '0' };
const $ = s => document.querySelector(s);
const gl = $('#gl'), flightEl = $('#flight'), screenEl = $('#screen');

let view, hud;
const sound = new Sound();
let mission = null, state = 'boot', warp = 1, acc = 0, last = 0, mapMode = false;
// Where Escape takes you from the current menu screen (null = already home / not a menu).
let escBack = null;
let camp = null, sc = null, watch = false;
let demoOn = false, demoAt = 0, idleSince = 0, liveAt = 0;
const DEMO = ['a3-first-lift', 'a1-rescue', 'a2-the-first-raid', 'a3-the-offer'], IDLE_DEMO = 90;
const keys = new Set(), mouse = { x: 0, y: 0, down: false, rightDown: false, drag: null, inside: false, steer: true };

function fatal(e) {
  screenEl.className = 'screen show';
  screenEl.innerHTML = `<div class="card"><div class="eyebrow">EX UNO: THE NOAH PROTOCOL</div><h2>Could not start</h2><p>This game needs a browser with 3D graphics (WebGL 2) switched on. Try a current Chrome, Edge, Firefox or Safari on a computer.</p><p class="small">${String(e && e.message || e)}</p></div>`;
}

// ------------------------------------------------------------------------------------------ screens
const FAN = 'Unofficial and fan-made, a work in progress. Not an official Ex Uno release and not endorsed by its creators. Ex Uno, its names and its story belong to Jon Hill. The ships, people, places and numbers in this game are placeholders invented for it, not Ex Uno canon.';

function show(kind, html) { screenEl.className = 'screen show ' + kind; screenEl.innerHTML = html; }
function hide() { screenEl.className = 'screen'; screenEl.innerHTML = ''; }

const esc = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const niceDate = d => new Date(d.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const talk = lines => lines.map(([who, text]) => `<div class="line"><b>${esc(who)}</b><span>${esc(text)}</span></div>`).join('');
/** The Interloper hangs where the bridge can see it: ahead of the ship as the mission opens, high and to port. */
function setSky(scn) {
  view.space.interloper = (scn.sky && scn.sky.interloper) || 0;
  // the Freeze: the ice edge and the city lights for this mission's date
  const u = view.space.earthMat.uniforms; u.uIce.value = iceLat(scn.date) * Math.PI / 180; u.uLights.value = lightsAt(scn.date);
  view.space.darkDir = norm(qRot(mission.carrier.q, [-0.3, 0.17, -0.9]));
}
function backdrop(scn) { mission = new Mission(scn, { seed: opt.seed, story: storyFor(camp || newCampaign()) }); setSky(scn); view.reset(); view.mode = 'chase'; mapMode = false; flightEl.hidden = true; }

// Small inline icons for the title menu, our own line work, drawn in the game's accent colour.
const MENU_IC = {
  play: '<polygon points="8 5 19 12 8 19" fill="currentColor" stroke="none"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  log: '<path d="M6 4h10a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2z"/><path d="M9 8h6M9 12h6"/>',
  globe: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.6 2.6 2.6 13 0 16M12 4c-2.6 2.6-2.6 13 0 16"/>',
  flask: '<path d="M9 3h6M10 3v6l-4.4 8.2A1.6 1.6 0 0 0 7 20h10a1.6 1.6 0 0 0 1.4-2.8L14 9V3"/><path d="M8 14.5h8"/>',
  compass: '<circle cx="12" cy="12" r="8"/><polygon points="15.5 8.5 11 11 8.5 15.5 13 13" fill="currentColor" stroke="none"/>',
  info: '<circle cx="12" cy="12" r="8"/><path d="M12 16v-4"/><path d="M12 8.5h.01"/>',
  keys: '<rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="M7 11h.01M11 11h.01M15 11h.01M8 14.5h8"/>',
  ship: '<path d="M4 13h16l-2 5a2 2 0 0 1-1.8 1.2H7.8A2 2 0 0 1 6 18z"/><path d="M12 13V5M8 8h8M12 3v2"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/>',
  whatsnew: '<path d="M12 3l2.2 5.4L20 10l-5.8 1.6L12 17l-2.2-5.4L4 10l5.8-1.6z"/>',
};
const mIcon = k => `<svg class="mr-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MENU_IC[k]}</svg>`;
const mRow = (id, icon, label, desc, cls = '') => `<button class="menu-row ${cls}" id="${id}">${mIcon(icon)}<span class="mr-label">${label}</span><span class="mr-desc">${desc}</span></button>`;

function titleScreen() {
  state = 'title'; escBack = null; demoOn = false; $('#demo').hidden = true; idleSince = performance.now();
  const saved = load(localStorage);
  backdrop((saved && nextMission(saved)) || MISSIONS[0]);
  show('title', `<div class="card menu">
    <div class="series">EX UNO</div>
    <h1>The Noah Protocol</h1>
    <div class="eyebrow tagline">AN INTERACTIVE STORY · AN UNOFFICIAL FAN GAME</div>
    <p class="lead">2089. A dark world is falling toward the Moon. You have eight years, one ship, and seats for far too few.</p>
    ${saved ? `<p class="grade">${saved.ship.toUpperCase()} · ${saved.log.length} OF ${MISSIONS.length} MISSIONS · ${saved.saved.toLocaleString('en-US')} PEOPLE BROUGHT ABOARD</p>` : ''}
    <div class="mgroup"><div class="glabel">PLAY</div>
      ${saved
        ? mRow('s-cont', 'play', 'CONTINUE', 'resume your story', 'primary') + mRow('s-new', 'plus', 'NEW STORY', 'begin again from 2089')
        : mRow('s-new', 'play', 'BEGIN', 'start the story in 2089', 'primary')}
      ${mRow('s-missions', 'target', 'MISSIONS', 'the campaign, mission by mission')}
      ${mRow('s-skirmish', 'play', 'SKIRMISH', 'instant fleet battles and dogfights')}
      ${mRow('s-log', 'log', "SHIP'S LOG", 'past runs and kept stories')}
    </div>
    <div class="mgroup"><div class="glabel">LEARN AND TOUR</div>
      ${mRow('s-history', 'globe', 'THE STORY SO FAR', 'how the world ends')}
      ${mRow('s-science', 'flask', 'THE SCIENCE', 'the maths that moves the ships')}
      ${mRow('s-fleet', 'ship', 'THE FLEET', 'the ships, and why they matter')}
      ${mRow('s-intros', 'film', 'CINEMATICS', 'the film that opens each act')}
      ${mRow('s-demo', 'compass', 'WATCH A DEMO', 'a mission, flown by itself')}
    </div>
    <div class="mgroup"><div class="glabel">MORE</div>
      ${mRow('s-whatsnew', 'whatsnew', "WHAT'S NEW", 'recent updates and graphics upgrades')}
      <div class="mpair">${mRow('s-about', 'info', 'ABOUT EX UNO', '', 'half')}${mRow('s-keys', 'keys', 'HOW TO FLY', '', 'half')}</div>
    </div>
    <p class="small">${FAN}</p></div>`);
  if (saved) $('#s-cont').onclick = () => { sound.start(); sound.click(); camp = saved; deck(); };
  $('#s-new').onclick = () => { sound.start(); sound.click(); if (saved && !$('#s-new').dataset.sure) { $('#s-new').dataset.sure = 1; $('#s-new').textContent = 'ERASE AND START AGAIN?'; return; } camp = newCampaign(); save(localStorage, camp); prologue(); };
  $('#s-missions').onclick = () => { sound.start(); sound.click(); camp = saved || newCampaign(); missionList(titleScreen); };
  $('#s-skirmish').onclick = () => { sound.start(); sound.click(); skirmishScreen(titleScreen); };
  $('#s-log').onclick = () => { sound.start(); sound.click(); camp = saved || newCampaign(); logScreen(titleScreen); };
  $('#s-demo').onclick = () => { sound.start(); sound.click(); demo(); };
  $('#s-history').onclick = () => { sound.start(); sound.click(); readScreen(historyHtml(ACTS), titleScreen); };
  $('#s-science').onclick = () => { sound.start(); sound.click(); readScreen(scienceHtml(), titleScreen); };
  $('#s-fleet').onclick = () => { sound.start(); sound.click(); fleetScreen(titleScreen); };
  $('#s-intros').onclick = () => { sound.start(); sound.click(); introsScreen(titleScreen); };
  $('#s-whatsnew').onclick = () => { sound.start(); sound.click(); whatsNewScreen(titleScreen); };
  $('#s-about').onclick = () => { sound.start(); sound.click(); readScreen(aboutHtml(), titleScreen); };
  $('#s-keys').onclick = () => { sound.start(); sound.click(); keysScreen(titleScreen); };
}

/** What's New: shown on launch when a release is unseen, and reachable from the title menu. */
function whatsNewScreen(back, { onLaunch = false } = {}) {
  state = 'briefing'; escBack = null; // this screen runs its own Esc/Enter handler (below)
  if (onLaunch) {
    const saved = load(localStorage);
    backdrop((saved && nextMission(saved)) || MISSIONS[0]);
  }
  let seen = null;
  try { seen = localStorage.getItem(SEEN_KEY); } catch { seen = null; }
  const unseen = unseenReleases(seen, RELEASES);
  show('', whatsNewHtml({ unseen, list: RELEASES, onLaunch }));
  const close = () => {
    removeEventListener('keydown', onKey);
    markWhatsNewSeen(localStorage, RELEASES[0]?.id);
    sound.click();
    back();
  };
  const onKey = e => { if (state !== 'briefing') return; if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); close(); } };
  addEventListener('keydown', onKey);
  $('#s-wn-ok').onclick = () => { sound.start(); close(); };
}

/** A page to read, over the live scene. */
function readScreen(html, back) {
  state = 'briefing'; escBack = back;
  show('', `<div class="card wide">${html}<div class="btns"><button class="go" id="s-back">BACK</button></div></div>`);
  liveAt = 0;
  $('#s-back').onclick = () => { sound.click(); back(); };
}

/** The fleet codex: a live viewer plus a selector that swaps which ship it turns. */
function fleetScreen(back) {
  readScreen(fleetHtml(), back);
  const frame = $('#fleet-frame'), chips = [...screenEl.querySelectorAll('.fleet-chip')], caps = [...screenEl.querySelectorAll('.fleet-entry')];
  const pick = i => {
    const f = FLEET[i]; if (!f) return;
    chips.forEach(c => c.classList.toggle('on', +c.dataset.i === i));
    caps.forEach(c => c.classList.toggle('on', +c.dataset.i === i));
    if (frame) frame.src = `models.html?m=${f.m}&spin=1&zoom=1.05&yaw=0.7&pitch=0.26`;
  };
  chips.forEach(c => { c.onclick = () => { sound.click(); pick(+c.dataset.i); }; });
}

/** Demo mode: the crew flies a few missions from a throwaway story, one after another. Nothing is saved. */
function demo(i = 0) {
  demoOn = true; demoAt = i % DEMO.length; watch = true;
  camp = newCampaign();
  begin(MISSIONS.find(m => m.id === DEMO[demoAt]) || MISSIONS[0]);
  $('#demo').hidden = false;
}
function endDemo() { if (!demoOn) return; demoOn = false; watch = false; camp = null; doneAt = 0; $('#demo').hidden = true; flightEl.hidden = true; titleScreen(); }

/** The ship's log: every mission flown in this story, and the stories kept aside. */
function logScreen(back) {
  state = 'briefing'; escBack = back;
  const rows = camp.log.map(id => { const m = MISSIONS.find(x => x.id === id), d = camp.done[id]; if (!m || !d) return '';
    return `<div class="entry ${d.success ? '' : 'failed'}"><div class="eyebrow">MISSION ${m.n} · ${niceDate(m.date).toUpperCase()} · ${esc(m.title.toUpperCase())}</div>
      <p><b>${esc(d.title)}.</b> ${esc(d.text)}</p>
      <div class="meta"><span>${d.saved ? d.saved.toLocaleString('en-US') + ' brought aboard' : ''}${d.saved && d.lost ? ' · ' : ''}${d.lost ? d.lost.toLocaleString('en-US') + ' lost' : ''}</span><button class="again" data-id="${m.id}">FLY IT AGAIN</button></div></div>`; }).join('');
  const ks = kept(localStorage);
  const when = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  show('', `<div class="card wide"><div class="eyebrow">${esc(camp.ship.toUpperCase())} · ${camp.log.length} OF ${MISSIONS.length} MISSIONS</div><h2>Ship's log</h2>
    ${rows || '<p>Nothing is written here yet. The log fills as you fly.</p>'}
    <div class="eyebrow" style="margin-top:18px">KEPT STORIES</div>
    <p class="small" style="margin:4px 0 8px">The story in progress saves itself after every mission. Keep a copy here to come back to this point later, for instance before a decision you want to try both ways. Up to ${KEPT_MAX} are kept on this computer.</p>
    ${ks.map((k, i) => `<div class="kept"><span>${esc(when(k.when))} · ${esc(k.name)}</span><span><button class="recall" data-i="${i}">RECALL</button><button class="drop" data-i="${i}">ERASE</button></span></div>`).join('')}
    <div class="btns"><button class="go" id="s-back">BACK</button>${camp.log.length ? '<button id="s-keep">KEEP A COPY OF THIS STORY</button>' : ''}</div></div>`);
  for (const b of screenEl.querySelectorAll('.again')) b.onclick = () => { sound.click(); briefing(MISSIONS.find(m => m.id === b.dataset.id)); };
  for (const b of screenEl.querySelectorAll('.recall')) b.onclick = () => { sound.click(); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'REPLACE THE STORY IN PROGRESS?'; return; } const c = recall(localStorage, Number(b.dataset.i)); if (c) { camp = c; deck(); } };
  for (const b of screenEl.querySelectorAll('.drop')) b.onclick = () => { sound.click(); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'SURE?'; return; } dropKept(localStorage, Number(b.dataset.i)); logScreen(back); };
  const kp = $('#s-keep'); if (kp) kp.onclick = () => { sound.click(); keep(localStorage, camp); logScreen(back); };
  $('#s-back').onclick = () => { sound.click(); back(); };
}

function prologue() {
  state = 'briefing'; escBack = titleScreen;
  show('', `<div class="card">
    <div class="eyebrow">2089</div><h2>Before</h2>
    <p class="lead">It is 2089, and humanity is spread across System 1 — Earth, the Moon, Mars and the colonies out to the edge of the planets. You hold a captain's commission in the Royal Space Navy.</p>
    <p>You have been given RSN Windward: four hundred metres of carrier-transport, a hangar of small craft, and a crew that served another captain for nine years.</p>
    <p>Out past the Moon, an astronomer has found a patch of sky where the stars are in the wrong place.</p>
    <div class="btns"><button class="go" id="s-go">GO ABOARD</button></div></div>`);
  $('#s-go').onclick = () => { sound.click(); deck(); };
}

/** The command deck: where the story is told between missions. */
function deck() {
  state = 'briefing'; escBack = titleScreen; watch = false;
  const next = nextMission(camp), lastId = camp.log[camp.log.length - 1], lastDone = lastId && camp.done[lastId];
  if (next) backdrop(next);
  const act = next ? ACTS[next.act - 1] : null;
  show('', `<div class="card wide">
    <div class="eyebrow">COMMAND DECK · ${esc(camp.ship.toUpperCase())}${next ? ' · ' + niceDate(next.date).toUpperCase() : ''}</div>
    ${next ? `<div class="count"><div><b>${daysLeft(next.date).toLocaleString('en-US')}</b><span>DAYS TO DEPARTURE</span></div><div><b>${camp.saved.toLocaleString('en-US')}</b><span>BROUGHT ABOARD</span></div><div><b>${camp.lost.toLocaleString('en-US')}</b><span>LOST</span></div><div><b>${camp.log.length} / ${MISSIONS.length}</b><span>MISSIONS</span></div></div>` : ''}
    ${lastDone && next ? `<div class="log"><div class="eyebrow">SHIP'S LOG</div><p><b>${esc(lastDone.title)}.</b> ${esc(lastDone.text)}</p></div>` : ''}
    ${next ? `<div class="eyebrow">ACT ${next.act} · ${esc(act.title.toUpperCase())} · MISSION ${next.n}</div>
      <h2>${esc(next.title)}</h2>
      <div class="talk">${talk(introOf(next, storyFor(camp)))}</div>
      <div class="btns"><button class="go" id="s-orders">ORDERS</button><button id="s-sit">SITUATION</button><button id="s-list">MISSIONS</button><button id="s-dlog">SHIP'S LOG</button><button id="s-crew">CREW</button><button id="s-title">MAIN MENU</button></div>`
    : (() => { const e = ending(camp); return `<div class="eyebrow">THE RECORD OF ${esc(camp.ship.toUpperCase())} · 2089 TO 2097</div>
      <h2>${esc(e.title)}</h2><p class="lead">${esc(e.lead)}</p>
      <div class="stats n3">${e.tally.map(([k, v]) => `<div><b>${esc(v)}</b><span>${esc(k.toUpperCase())}</span></div>`).join('')}</div>
      <div class="epilogue">${e.paras.map(t => `<p>${esc(t)}</p>`).join('')}</div>
      <div class="eyebrow" style="margin-top:16px">THE END</div>
      <p class="small">Ex Uno: The Noah Protocol is an unofficial fan game set in the Ex Uno universe, which was created by and belongs to Jon Hill. Every ship, person, place and number in this story was invented for the game. Any mission can be flown again from the list, and a new story will remember different things.</p>
      <div class="btns"><button class="go" id="s-list">MISSIONS</button><button id="s-dlog">SHIP'S LOG</button><button id="s-crew">CREW</button><button id="s-title">MAIN MENU</button></div>`; })()}
  </div>`);
  if (next) $('#s-orders').onclick = () => { sound.click(); briefing(next); };
  $('#s-list').onclick = () => { sound.click(); missionList(); };
  $('#s-dlog').onclick = () => { sound.click(); logScreen(deck); };
  if (next) $('#s-sit').onclick = () => { sound.click(); situation(next); };
  $('#s-crew').onclick = () => { sound.click(); crewScreen(); };
  $('#s-title').onclick = () => { sound.click(); titleScreen(); };
}

/** Every lift site in the story, in the order the story reaches it. */
function liftSites(next) {
  const seen = new Map();
  MISSIONS.forEach((m, i) => { const st = m.place && m.place.site; if (!st) return; const k = st.name, was = seen.get(k);
    const state = m === next ? 'next' : camp.done[m.id] ? 'used' : i < MISSIONS.indexOf(next) ? 'used' : 'ahead';
    if (!was || state === 'next' || (was.state === 'ahead' && state === 'used')) seen.set(k, { ...st, state }); });
  return [...seen.values()];
}
let mapInfo = null;
/** The situation: the world as it stands before the next mission. */
function situation(next) {
  state = 'briefing'; escBack = deck;
  const ice = iceLat(next.date), lights = lightsAt(next.date), pl = next.place || {};
  const where = pl.primary === 'moon' ? 'moon' : pl.primary === 'yard' ? 'yard' : 'earth';
  const sites = liftSites(next), used = sites.filter(x => x.state === 'used').length;
  mapInfo = { ice, sites, where, ship: where === 'earth' && pl.lat !== undefined ? { lat: pl.lat, lon: pl.lon } : null };
  show('', `<div class="card wide">
    <div class="eyebrow">SITUATION · ${niceDate(next.date).toUpperCase()} · ${daysLeft(next.date).toLocaleString('en-US')} DAYS TO DEPARTURE</div>
    <h2>The world today</h2>
    <canvas id="sitmap"></canvas>
    <div class="stats n4"><div><b>${ice.toFixed(0)}°</b><span>ICE LINE (WAS 66° IN 2089)</span></div><div><b>${Math.round(lights * 100)}%</b><span>CITY LIGHTS STILL ON</span></div><div><b>${used} / ${sites.length}</b><span>LIFT SITES USED</span></div><div><b>${camp.saved.toLocaleString('en-US')}</b><span>BROUGHT ABOARD</span></div></div>
    <p><b>Next:</b> ${esc(next.title)}, ${esc(next.where.split(' · ')[0].replace(/^[A-Z]/, c => c.toLowerCase()))}. ${where === 'yard' ? 'The Ark Yard holds station at the stable point 60 degrees behind the Moon.' : where === 'moon' ? 'The Windward is in orbit around the Moon.' : 'The ice has reached ' + ice.toFixed(0) + ' degrees north and south.'}</p>
    <div class="btns"><button class="go" id="s-back">BACK</button></div>
    <p class="small">The ice line, the lights and the lift sites are invented for this game, not Ex Uno canon. The coastlines are the real Earth.</p></div>`);
  drawMap($('#sitmap'), { ...mapInfo, t: 0 });
  $('#s-back').onclick = () => { sound.click(); deck(); };
}

function missionList(back = deck) {
  state = 'briefing'; escBack = back;
  let h = '';
  for (const a of ACTS) {
    const ms = MISSIONS.filter(m => m.act === a.n);
    h += `<div class="eyebrow">ACT ${a.n} · ${a.title.toUpperCase()} · ${a.years}</div><p class="small" style="margin:2px 0 8px">${a.line}</p>`;
    if (!ms.length) h += '<p class="small">Not built yet.</p>';
    for (const m of ms) {
      const i = MISSIONS.indexOf(m), d = camp.done[m.id], open = i <= camp.at;
      h += `<button class="mrow ${d ? (d.success ? 'done' : 'failed') : ''}" data-id="${m.id}" ${open ? '' : 'disabled'}><span>${m.n}. ${esc(m.title)}</span><span>${d ? esc(d.title) : open ? 'next' : ''}</span></button>`;
    }
  }
  show('', `<div class="card wide"><div class="eyebrow">THE STORY SO FAR</div><h2>Missions</h2>${h}<div class="btns"><button class="go" id="s-back">BACK</button></div></div>`);
  for (const b of screenEl.querySelectorAll('.mrow')) b.onclick = () => { sound.click(); briefing(MISSIONS.find(m => m.id === b.dataset.id)); };
  $('#s-back').onclick = () => { sound.click(); back(); };
}

function crewScreen() {
  state = 'briefing'; escBack = deck;
  const f = camp.flags, notes = [];
  if (f.brotherSaved === true) notes.push('Mateo Reyes of Kepler Deep is alive. You pulled his pod out of the debris field.');
  if (f.brotherSaved === false) notes.push('Mateo Reyes of Kepler Deep was not found.');
  if (f.saved_riggers === true && f.saved_families === true) notes.push('Everyone on Kestrel Ring came across. Joss Varga has not forgotten it.');
  else if (f.saved_riggers === false) notes.push('The dock arm of Kestrel Ring went dark. Joss Varga walked out of it alone.');
  else if (f.saved_families === false) notes.push('The habitat arc of Kestrel Ring went dark. Joss Varga knows who was first.');
  if (f.data) notes.push(f.data === 'open' ? 'You told the world about the Interloper.' : 'You sent the Interloper data under seal.');
  if (f.camp) notes.push(f.camp === 'rescue' ? 'You missed the burn window to pick up the miners of Shackleton camp.' : 'You kept the burn window. Five of the twelve at Shackleton camp lived.');
  if (f.pace) notes.push(f.pace === 'fast' ? 'The Ark Yard runs double shifts on your word.' : 'The Ark Yard keeps safe shifts on your word.');
  if (f.crippled) notes.push(f.crippled === 'aboard' ? 'You took twenty people off a crippled raider. Tomas Hale remembers it.' : 'You left a crippled raider a beacon and a day of air.');
  if (f.load) notes.push(f.load === 'over' ? 'You loaded everyone at the fence on the last lift from the Gulf.' : 'Three hundred people watched the last lift leave the Gulf from behind a fence.');
  if (f.barge) notes.push(f.barge === 'give' ? 'You gave Hale the ice barge: water for four thousand people on the ice.' : 'You refused Hale the ice barge and held the yard.');
  if (f.list) notes.push(f.list === 'sign' ? 'You signed the riggers and their families on to Ark One.' : 'You would not open the list for the riggers of the Ark Yard.');
  if (f.stow) notes.push(f.stow === 'hide' ? 'Forty people climbed the gear legs at Cape Fear. Your count said eight hundred.' : 'Forty people climbed the gear legs at Cape Fear. You called it in and they were sent back down.');
  if (f.berths) notes.push(f.berths === 'together' ? 'You berthed the families together on Ark One, against the list.' : 'You berthed Ark One as the list said, and families were split between ships.');
  if (f.cruiser) notes.push(f.cruiser === 'accept' ? 'You put eleven hundred names from Norfolk on the list, and the cruiser Halcyon flies with you.' : 'You would not trade seats for the guns of the cruiser Halcyon.');
  if (f.hauler) notes.push({ seize: 'You took the hauler Marguerite for her drive. Her people were held for the list.', yard: 'You brought Marguerite and her six hundred to the Ark Yard as hands.', free: 'You let Marguerite go and logged her drive as not worth the trip.' }[f.hauler]);
  if (f.deal) notes.push({ hull: 'You promised Tomas Hale a hull: a thirteenth keel in the Ark Yard.', carry: 'You promised Tomas Hale the Windward\'s own hold on the last day.', none: 'You had nothing to give Tomas Hale.' }[f.deal]);
  if (f.pad) notes.push(f.pad === 'camp' ? 'At Canaveral you lifted the camp and left the list on the pad.' : 'At Canaveral you lifted the list and left the camp on the shelf.');
  if (f.hold) notes.push(f.hold === 'stay' ? 'On the last day the Windward waited for the pad crews.' : 'On the last day the Windward left with the fleet, on time.');
  if (f.crew) notes.push(f.crew === 'truth' ? 'The crew know everything the order says.' : 'The crew have not been told what the order says.');
  show('', `<div class="card wide"><div class="eyebrow">${esc(camp.ship.toUpperCase())}</div><h2>Crew and people</h2>
    <div class="talk">${CAST.filter(c => !c.from || camp.at >= c.from - 1).map(c => `<div class="line"><b>${esc(c.name)}</b><span>${esc(c.role)}</span></div>`).join('')}</div>
    ${notes.length ? `<div class="eyebrow" style="margin-top:14px">WHAT YOU HAVE DONE</div>${notes.map(n => `<p>${esc(n)}</p>`).join('')}` : ''}
    <div class="btns"><button class="go" id="s-back">BACK</button></div><p class="small">${FAN}</p></div>`);
  $('#s-back').onclick = () => { sound.click(); deck(); };
}

function briefing(scn) {
  // The first time the player reaches an act's first mission, its intro cinematic plays first.
  const info = introFor(scn.id);
  if (info && camp && !camp.flags[info.flag] && !opt.auto && !demoOn) {
    camp.flags[info.flag] = true; save(localStorage, camp);
    playIntro(info, () => showBriefing(scn), false);
    return;
  }
  showBriefing(scn);
}

let introKeyHandler = null;
/** Play an act intro over a dim stage: the clip if it is there, else a title-and-narration card. A
 *  SKIP/CLOSE button and Escape always end it; a clip that will not load falls back without blocking. */
function playIntro(info, done, replay) {
  state = 'intro';
  const stage = opt.introVideo
    ? `<video id="intro-vid" class="intro-vid" playsinline preload="auto" src="media/intros/${info.key}.mp4"></video>`
    : `<div class="intro-vid intro-text"><div class="eyebrow">ACT ${info.act} · ${esc(info.years)}</div><h2>${esc(info.title)}</h2><p>${esc(info.line)}</p></div>`;
  show('intro', `<div class="intro-wrap">
    <div class="intro-stage">${stage}
      <div class="intro-text intro-fallback" id="intro-fallback" hidden><div class="eyebrow">ACT ${info.act} · ${esc(info.years)}</div><h2>${esc(info.title)}</h2><p>${esc(info.line)}</p></div>
    </div>
    <div class="intro-bar">
      <div class="intro-cap"><span class="eyebrow">ACT ${info.act} · ${esc(info.title.toUpperCase())}</span><span class="intro-disc">Fan-made cinematic, AI-generated · not Ex Uno canon</span></div>
      <button class="go" id="intro-skip">${replay ? 'CLOSE' : 'SKIP'}</button>
    </div>
  </div>`);
  let ended = false;
  const finish = () => {
    if (ended) return; ended = true;
    if (introKeyHandler) { removeEventListener('keydown', introKeyHandler); introKeyHandler = null; }
    const v = $('#intro-vid'); if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* already gone */ } }
    done();
  };
  if (introKeyHandler) { removeEventListener('keydown', introKeyHandler); }
  introKeyHandler = e => { if (e.key === 'Escape') { e.preventDefault(); finish(); } };
  addEventListener('keydown', introKeyHandler);
  $('#intro-skip').onclick = () => { sound.click(); finish(); };
  const v = $('#intro-vid');
  if (v) {
    v.addEventListener('ended', finish);
    v.addEventListener('error', () => { const f = $('#intro-fallback'); if (f) f.hidden = false; v.hidden = true; });
    const pr = v.play();
    if (pr && pr.catch) pr.catch(() => { v.muted = true; const p2 = v.play(); if (p2 && p2.catch) p2.catch(() => {}); });
  }
}

const SKIRMISH_KEY = 'exuno-noah.skirmish.v1';
function loadSkirmishBest() { try { return JSON.parse(localStorage.getItem(SKIRMISH_KEY) || '{}'); } catch { return {}; } }
function saveSkirmishBest(id, kills, time) {
  try {
    const b = loadSkirmishBest(), prev = b[id];
    if (!prev || kills > prev.kills || (kills === prev.kills && time < prev.time)) {
      b[id] = { kills, time: Math.round(time) };
      localStorage.setItem(SKIRMISH_KEY, JSON.stringify(b));
    }
  } catch { /* private mode */ }
}

/** Instant-action Skirmish selector with craft & difficulty loadout. */
function skirmishScreen(back = titleScreen) {
  state = 'briefing'; escBack = back;
  let craft = 'interceptor', diff = 'standard';
  const render = () => {
    const best = loadSkirmishBest();
    const rows = SKIRMISHES.map((s, i) => {
      const rec = best[s.id] ? ` · BEST: ${best[s.id].kills} KILLS IN ${best[s.id].time}s` : '';
      return `<button class="mrow" data-i="${i}"><span><b>${esc(s.title)}</b><small>${esc(s.desc)}${esc(rec)}</small></span><i>FLY</i></button>`;
    }).join('');
    show('', `<div class="card wide"><div class="eyebrow">INSTANT ACTION</div><h2>Skirmish</h2>
      <p class="small" style="margin-bottom:10px">Jump straight into fleet combat with full missiles, flares, and boost. Does not affect your campaign log.</p>
      <div class="btns" style="margin-bottom:12px">
        <button id="sk-craft">FLY AS: ${craft === 'interceptor' ? 'SWIFT INTERCEPTOR' : 'RSN WINDWARD'}</button>
        <button id="sk-diff">DIFFICULTY: ${diff === 'veteran' ? 'VETERAN (+RAIDERS)' : 'STANDARD'}</button>
      </div>
      <div class="list">${rows}</div>
      <div class="btns"><button id="s-back">BACK</button></div></div>`);
    $('#sk-craft').onclick = () => { sound.click(); craft = craft === 'interceptor' ? 'carrier' : 'interceptor'; render(); };
    $('#sk-diff').onclick = () => { sound.click(); diff = diff === 'standard' ? 'veteran' : 'standard'; render(); };
    for (const b of screenEl.querySelectorAll('.mrow')) b.onclick = () => {
      sound.click(); watch = false;
      const base = SKIRMISHES[Number(b.dataset.i)];
      const scn = {
        ...base,
        setup(m) {
          base.setup(m);
          if (diff === 'veteran') m.raid(2, { from: 5600, tough: 1.25 });
        },
        steps: craft === 'carrier'
          ? (m) => base.steps(m).filter(st => !st.text || !/launch/i.test(st.text))
          : base.steps,
      };
      begin(scn);
    };
    $('#s-back').onclick = () => { sound.click(); back(); };
  };
  render();
}

/** The Cinematics page: watch any act intro again. */
function introsScreen(back) {
  state = 'briefing'; escBack = back;
  const rows = INTROS.map(i => `<div class="intro-row">
    <div><div class="eyebrow">ACT ${i.act} · ${esc(i.years)}</div><div class="fleet-name">${esc(i.title)}</div></div>
    <button class="go intro-watch" data-id="${i.id}">WATCH</button></div>`).join('');
  show('', `<div class="card wide"><div class="eyebrow">CINEMATICS</div><h2>Act intros</h2>
    <p class="lead">The story-so-far films that open each act. Watch any of them again.</p>
    ${rows}
    <p class="small">These cinematics are fan-made for this game and AI-generated; they are not Ex Uno artwork or canon. Ex Uno, its names and its story belong to Jon Hill.</p>
    <div class="btns"><button class="go" id="s-back">BACK</button></div></div>`);
  $('#s-back').onclick = () => { sound.click(); back(); };
  screenEl.querySelectorAll('.intro-watch').forEach(b => { b.onclick = () => { sound.click(); const info = introFor(b.dataset.id); if (info) playIntro(info, () => introsScreen(back), true); }; });
}

function showBriefing(scn) {
  state = 'briefing'; escBack = deck; sc = scn;
  if (!mission || mission.sc !== scn) backdrop(scn);
  show('', `<div class="card">
    <div class="eyebrow">ORDERS · ${esc(camp.ship.toUpperCase())} · ${esc(scn.where.toUpperCase())}</div>
    <h2>${esc(scn.title)}</h2>
    ${scn.brief.map((t, i) => `<p${i ? '' : ' class="lead"'}>${i ? `<b>${i}.</b> ` : ''}${esc(t)}</p>`).join('')}
    <p>Your crew can fly any step for you: press <kbd>H</kbd> for helm assist at any time, and again to take the controls back. The decisions are always yours.</p>
    <div class="btns"><button class="go" id="s-go">TAKE THE BRIDGE</button><button id="s-watch">WATCH IT FLOWN</button><button id="s-keys">HOW TO FLY</button><button id="s-back">BACK</button></div></div>`);
  $('#s-go').onclick = () => { sound.click(); watch = false; begin(scn); };
  $('#s-watch').onclick = () => { sound.click(); watch = true; begin(scn); };
  $('#s-keys').onclick = () => { sound.click(); keysScreen(() => briefing(scn)); };
  $('#s-back').onclick = () => { sound.click(); deck(); };
}

function keysScreen(back) {
  const prev = state; state = prev === 'flight' ? 'paused' : prev;
  if (prev !== 'flight') escBack = back;
  keys.clear(); mouse.down = false; mouse.drag = null; mouse.inside = false;
  const k = (a, b) => `<div><span>${a}</span><span>${b}</span></div>`;
  show('', `<div class="card">
    <div class="eyebrow">HOW TO FLY</div><h2>Controls</h2>
    <div class="keys">
      <div class="col"><h3>YOUR SHIP (THE CARRIER)</h3>
        ${k('Drive up / down', '<kbd>W</kbd> <kbd>S</kbd>')}${k('Full drive / cut', '<kbd>Z</kbd> <kbd>X</kbd>')}${k('Turn', '<kbd>A</kbd> <kbd>D</kbd> or arrows')}${k('Nose up / down', '<kbd>↓</kbd> <kbd>↑</kbd>')}${k('Roll', '<kbd>Q</kbd> <kbd>E</kbd>')}
        ${k('Face the target', '<kbd>1</kbd>')}${k('Face backwards to brake', '<kbd>2</kbd>')}${k('Face the way you move', '<kbd>3</kbd>')}${k('Look around', 'drag the mouse')}${k('Launch a small craft', '<kbd>L</kbd>')}</div>
      <div class="col"><h3>INTERCEPTOR AND TUG</h3>
        ${k('Steer (mouse)', 'move cursor from center ring')}${k('Steer (keys)', 'arrow keys')}${k('Mouse aim on / off', '<kbd>Y</kbd> or hold right-click')}${k('Faster / slower', '<kbd>W</kbd> <kbd>S</kbd>')}${k('Stop / full speed', '<kbd>X</kbd> <kbd>Z</kbd>')}${k('Slide sideways / up-down', '<kbd>A</kbd> <kbd>D</kbd> · <kbd>R</kbd> <kbd>F</kbd>')}${k('Roll', '<kbd>Q</kbd> <kbd>E</kbd>')}
        ${k('Fire gun', '<kbd>Space</kbd> or left-click')}${k('Fire guided missile', '<kbd>G</kbd>')}${k('Deploy flares', '<kbd>C</kbd>')}${k('Next raider / contact', '<kbd>T</kbd> / <kbd>Tab</kbd>')}${k('Flight assist on / off', '<kbd>V</kbd>')}</div>
      <div class="col"><h3>BOTH</h3>
        ${k('Afterburner boost', '<kbd>Shift</kbd>')}${k('Escort: Cover / Attack / Hold', '<kbd>4</kbd> <kbd>5</kbd> <kbd>6</kbd>')}${k('Helm assist: the crew flies', '<kbd>H</kbd>')}${k('Orbital map', '<kbd>M</kbd>')}${k('Clock faster / slower', '<kbd>.</kbd> <kbd>,</kbd>')}</div>
      <div class="col"><h3>MOUSE &amp; SYSTEM</h3>
        ${k('Zoom camera / map', 'mouse wheel')}${k('Rotate carrier / map view', 'left-drag mouse')}${k('Pause and controls', '<kbd>P</kbd> or <kbd>Esc</kbd>')}${k('Sound on / off', '<kbd>N</kbd>')}</div>
    </div>
    <p class="small">Place the cursor inside the center ring to fly straight; move it outside the ring to turn smoothly (or press <kbd>Y</kbd> to toggle mouse aim). With flight assist on, the interceptor holds the speed you set against the nearest big craft and cancels sideways drift. Orbits are real: gravity from the Earth, Moon and Sun acts on every craft all the time.</p>
    <div class="btns"><button class="go" id="s-ok">${prev === 'flight' ? 'RESUME' : 'BACK'}</button>${prev === 'flight' ? '<button id="s-quit">LEAVE MISSION</button>' : ''}</div></div>`);
  $('#s-ok').onclick = () => { sound.click(); if (prev === 'flight') { hide(); state = 'flight'; last = performance.now(); } else back(); };
  const q = $('#s-quit'); if (q) q.onclick = () => { sound.click(); flightEl.hidden = true; if (sc && sc.id && sc.id.startsWith('skirmish-')) titleScreen(); else deck(); };
}

function choiceScreen() {
  const c = mission.pendingChoice; if (!c) return;
  state = 'choice'; keys.clear(); mouse.down = false; mouse.drag = null; mouse.inside = false;
  show('choice', `<div class="card"><div class="eyebrow">${esc(c.who.toUpperCase())}</div>
    <p class="lead">${esc(c.prompt)}</p>
    <div class="opts">${c.options.map((o, i) => `<button class="opt" data-i="${i}"><kbd>${i + 1}</kbd> ${esc(o.label)}</button>`).join('')}</div>
    <p class="small">The clock is stopped while you decide. What you choose stays chosen.</p></div>`);
  for (const b of screenEl.querySelectorAll('.opt')) b.onclick = () => pickChoice(Number(b.dataset.i));
}
function pickChoice(i) {
  if (state !== 'choice' || !mission.pendingChoice || i >= mission.pendingChoice.options.length) return;
  sound.click(); mission.choose(i); hide(); state = 'flight'; last = performance.now(); gl.focus();
}

function debrief(r) {
  state = 'debrief'; flightEl.hidden = true;
  const d = r.why && !r.success && r.why !== '' && mission.carrier.hull <= 0 ? { title: 'The Windward is lost', text: 'The ship did not come home. This is not how the story goes.' } : sc.debrief(mission, r);
  const lines = r.lines || [], shipLost = mission.carrier.hull <= 0;
  show('', `<div class="card">
    <div class="eyebrow">SHIP'S LOG · ${esc(sc.title.toUpperCase())}${watch || opt.auto ? ' · FLOWN BY THE CREW' : ''}</div>
    <h2>${esc(d.title)}</h2>
    <p class="lead">${esc(d.text)}</p>
    ${lines.length ? `<div class="stats n${Math.min(4, lines.length)}">${lines.slice(0, 4).map(([k, v]) => `<div><b>${esc(v)}</b><span>${esc(k.toUpperCase())}</span></div>`).join('')}</div>` : ''}
    <div class="btns">${shipLost ? '' : '<button class="go" id="s-cont">CONTINUE</button>'}<button class="${shipLost ? 'go' : ''}" id="s-again">FLY IT AGAIN</button></div>
    <p class="small">Continue writes this into the ship's log. Fly it again and it never happened. ${FAN}</p></div>`);
  const c = $('#s-cont'); if (c) c.onclick = () => { sound.click(); if (sc.id.startsWith('skirmish-')) { if (r.success) saveSkirmishBest(sc.id, mission.kills, mission.time); titleScreen(); return; } record(camp, sc, r, d); save(localStorage, camp); deck(); };
  $('#s-again').onclick = () => { sound.click(); if (sc.id.startsWith('skirmish-')) begin(sc); else briefing(sc); };
}

function begin(scn = sc) {
  hide(); sc = scn;
  mouse.inside = false; mouse.rightDown = false; mouse.x = 0; mouse.y = 0;
  if (!camp) camp = load(localStorage) || newCampaign();
  mission = new Mission(scn, { seed: opt.seed + (camp.done[scn.id] ? 1 : 0), story: storyFor(camp) });
  setSky(scn);
  view.reset(); view.mode = 'chase'; mapMode = false;
  hud.commQueue.length = 0; hud.commUntil = 0;
  hud.hitConfirmUntil = 0; hud.dmgFlashUntil = 0; hud.bannerUntil = 0; hud._objKey = '';
  $('#mtitle').textContent = 'EX UNO: THE NOAH PROTOCOL · ' + scn.title.toUpperCase();
  flightEl.hidden = false; state = 'flight'; warp = Math.max(1, opt.warp); acc = 0; last = performance.now();
  if (opt.auto || watch) mission.carrier.ctl.helm = mission.carrier.ctl.helmWanted = true;
  hud.banner(scn.title, 4);
  gl.focus();
}

// ------------------------------------------------------------------------------------------ keys and mouse
function setWarp(w) { warp = Math.max(1, Math.min(w, mission.maxWarp())); }
function toggleMap() { mapMode = !mapMode; view.mode = mapMode ? 'map' : 'chase'; }

window.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (['Tab', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
  idleSince = performance.now();
  if (demoOn) { e.preventDefault(); endDemo(); return; }
  if (state === 'paused' && (k === 'p' || k === 'Escape')) { const b = $('#s-ok'); if (b) b.click(); return; }
  if (state === 'choice' && /^[1-4]$/.test(k)) { pickChoice(Number(k) - 1); return; }
  // Escape steps back toward the main menu from any menu screen.
  if (k === 'Escape' && escBack && (state === 'briefing' || state === 'title')) {
    e.preventDefault(); sound.click(); escBack(); return;
  }
  if (state !== 'flight') return;
  sound.start();
  if (!e.repeat) {
    const m = mission;
    if (k === 'h') { const on = m.toggleHelm(); hud.banner(on ? 'Helm assist' : 'You have the controls', 1.6); sound.click(); }
    else if (k === 'l') { if (m.launch()) { mouse.inside = false; mouse.x = 0; mouse.y = 0; hud.banner('Launch', 2); mapMode = false; view.mode = 'chase'; } }
    else if (k === 'v' && m.playerCraft === 'fighter') { const on = m.toggleAssist(); hud.banner(on ? 'Flight assist on' : 'Drift: assist off', 1.6); sound.click(); }
    else if (k === 'y' && m.playerCraft === 'fighter') { mouse.steer = !mouse.steer; mouse.inside = mouse.steer; hud.banner(mouse.steer ? 'Mouse aim on' : 'Mouse aim off', 1.4); sound.click(); }
    else if (k === 't') { m.cycleTarget(true); sound.click(); }
    else if (k === 'Tab') { m.cycleTarget(false); sound.click(); }
    else if (k === '1') m.order('target'); else if (k === '2') m.order('retro'); else if (k === '3') m.order('pro');
    else if (k === '4') { m.setEscortOrder('cover'); hud.banner('Escorts: Cover convoy', 1.4); sound.click(); }
    else if (k === '5') { m.setEscortOrder('attack'); hud.banner('Escorts: Attack raiders', 1.4); sound.click(); }
    else if (k === '6') { m.setEscortOrder('hold'); hud.banner('Escorts: Hold fire', 1.4); sound.click(); }
    else if (k === 'g') { if (m.fireMissile()) hud.banner('Fox Two · Missile away', 1.4); }
    else if (k === 'c') { if (m.deployFlare()) hud.banner('Flares deployed', 1.2); }
    else if (k === 'm') { toggleMap(); sound.click(); }
    else if (k === '.') setWarp(warp * 2); else if (k === ',') setWarp(warp / 2);
    else if (k === 'p' || k === 'Escape') keysScreen();
    else if (k === 'n') { sound.setMuted(!sound.muted); hud.banner(sound.muted ? 'Sound off' : 'Sound on', 1.2); }
  }
  keys.add(k);
});
window.addEventListener('keyup', e => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
window.addEventListener('blur', () => { keys.clear(); mouse.down = false; mouse.rightDown = false; mouse.drag = null; mouse.inside = false; });
window.addEventListener('mousemove', () => { idleSince = performance.now(); });
window.addEventListener('mousedown', () => { idleSince = performance.now(); });
gl.addEventListener('mousemove', e => {
  const r = gl.getBoundingClientRect(), half = r.height * 0.35;
  mouse.x = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / half));
  mouse.y = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / half));
  mouse.inside = state === 'flight' && (mouse.steer || mouse.rightDown);
  if (mouse.drag && state === 'flight') {
    const dx = e.clientX - mouse.drag.x, dy = e.clientY - mouse.drag.y; mouse.drag = { x: e.clientX, y: e.clientY };
    if (mapMode) { view.map.yaw += dx * 0.006; view.map.pitch = Math.max(0.1, Math.min(1.45, view.map.pitch + dy * 0.005)); }
    else if (mission.playerCraft === 'carrier') { view.user.yaw -= dx * 0.006; view.user.pitch = Math.max(-1.2, Math.min(1.3, view.user.pitch + dy * 0.005)); }
  }
});
gl.addEventListener('mousedown', e => {
  if (demoOn) { endDemo(); return; }
  if (e.button === 2) { mouse.rightDown = true; mouse.inside = state === 'flight'; }
  else { mouse.down = true; mouse.drag = { x: e.clientX, y: e.clientY }; }
  gl.focus();
});
window.addEventListener('mouseup', () => { mouse.down = false; mouse.rightDown = false; mouse.drag = null; mouse.inside = mouse.steer; });
gl.addEventListener('mouseleave', () => { mouse.inside = false; mouse.rightDown = false; });
gl.addEventListener('wheel', e => {
  e.preventDefault();
  const f = Math.exp(e.deltaY * 0.0012);
  if (mapMode) view.map.dist = Math.max(1.25, Math.min(8, view.map.dist * f));
  else view.user.zoom = Math.max(0.45, Math.min(5, view.user.zoom * f));
}, { passive: false });
gl.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('resize', () => { if (view) { view.resize(); hud.resize(); } });
$('#b-map').onclick = () => { if (state === 'flight') toggleMap(); gl.focus(); };
$('#b-help').onclick = () => { if (state === 'flight') keysScreen(); };
$('#b-mute').onclick = () => { sound.setMuted(!sound.muted); gl.focus(); };

function readInput() {
  const inp = mission.input, on = k => keys.has(k) ? 1 : 0;
  const fighter = mission.playerCraft === 'fighter';
  inp.thrust = on('w') - on('s');
  inp.roll = on('e') - on('q');
  inp.cut = !!on('x'); inp.full = !!on('z');
  inp.boost = !!on('Shift');
  let pitch = on('ArrowDown') - on('ArrowUp'), yaw = on('ArrowRight') - on('ArrowLeft');
  if (fighter) {
    inp.strafeX = on('d') - on('a'); inp.strafeY = on('r') - on('f');
    if (!pitch && !yaw && mouse.inside && !mapMode) {
      const dz = 0.14, f = v => (Math.abs(v) < dz ? 0 : Math.sign(v) * Math.pow((Math.abs(v) - dz) / (1 - dz), 1.7) * 0.72);
      yaw = f(mouse.x); pitch = -f(mouse.y);
    }
    inp.fire = !!on(' ') || (mouse.down && !mapMode);
  } else {
    inp.strafeX = inp.strafeY = 0; inp.fire = false;
    yaw += on('d') - on('a');
  }
  inp.pitch = Math.max(-1, Math.min(1, pitch)); inp.yaw = Math.max(-1, Math.min(1, yaw));
}

// ------------------------------------------------------------------------------------------ the loop
function onEvents(list) {
  view.events(list, mission);
  for (const ev of list) {
    if (ev.type === 'comm') { hud.comm(ev); sound.comm(ev.kind); }
    else if (ev.type === 'shot') { const mine = ev.id === mission.player.id; if (mine || distTo(ev.id) < 2500) sound.shot(mine); }
    else if (ev.type === 'pdc') { if (distTo(ev.id) < 3000) sound.pdc(); }
    else if (ev.type === 'missile') { if (ev.id === mission.player.id || distTo(ev.id) < 4000) sound.missileFire(); }
    else if (ev.type === 'lock') { if (ev.id === mission.player.id) sound.missileLock(); }
    else if (ev.type === 'flare') { if (ev.id === mission.player.id || distTo(ev.id) < 3000) sound.flare(); }
    else if (ev.type === 'missileHit') { sound.boom(false); hud.hitConfirm(); }
    else if (ev.type === 'collision') { sound.hit(true); hud.dmgFlash(); }
    else if (ev.type === 'hit') {
      const mine = ev.id === mission.player.id;
      if (mine) hud.dmgFlash();
      else if (ev.by === 'interceptor' || ev.by === 'missile') { hud.hitConfirm(); sound.hitConfirm(); }
      if (mine || distTo(ev.id) < 4000) sound.hit(mine);
    }
    else if (ev.type === 'destroyed') { if (!ev.quiet) sound.boom(ev.kind === 'lifter'); if (ev.kind === 'lifter' || ev.kind === 'pod') hud.banner(ev.name + ' lost', 4, 'alert'); }
    else if (ev.type === 'scan') { sound.chime(); hud.banner(ev.name + ' read', 2); }
    else if (ev.type === 'grab') { sound.click(); hud.banner('Grapple holds', 1.6); }
    else if (ev.type === 'deliver') { sound.chime(); hud.banner(ev.name + ' aboard', 2); }
    else if (ev.type === 'aboard') { hud.banner('On the bridge', 2); view.mode = 'chase'; }
    else if (ev.type === 'step' && !ev.failed) sound.click();
    else if (ev.type === 'alarm') { sound.alarm(); hud.banner('Contacts', 3, 'alert'); if (warp > mission.maxWarp()) warp = 1; }
    else if (ev.type === 'bump') { const mine = ev.id === mission.player.id; sound.boom(false); if (mine) hud.banner((ev.vc > 40 ? 'Collision' : 'Hull contact'), 2.6, 'alert'); }
    else if (ev.type === 'breakoff') hud.banner('Raider breaking off', 2.5);
    else if (ev.type === 'dock') sound.chime();
    else if (ev.type === 'launch') sound.launch();
    else if (ev.type === 'landed') { sound.chime(); hud.banner('On the deck', 3); }
  }
}
function distTo(id) { const e = mission.world.byId(id), p = mission.player; return e ? Math.hypot(e.pos[0] - p.pos[0], e.pos[1] - p.pos[1], e.pos[2] - p.pos[2]) : 1e9; }

/** "Watch it flown": the crew's helm assist flies every step and launches when the raiders come. */
function crewFlies() {
  mission.player.ctl.helm = true;
  if (mission.canLaunch() && mission.time > mission.cfg.alarm + 4) { mission.launch(); mission.fighter.ctl.helm = true; }
}
/** For checks: run the mission forward `secs` seconds at once (no drawing in between). */
function skip(secs) {
  for (let k = 0, n = Math.round(secs / DT); k < n && mission.phase !== 'done'; k++) { if (mission.pendingChoice) { if (opt.auto) mission.choose(opt.pick); else break; } if (opt.auto || watch) crewFlies(); mission.step(DT); }
  const evs = mission.world.events.splice(0); if (evs.length) onEvents(evs.filter(e => e.type === 'comm').slice(-1));
  return mission.time;
}

let doneAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  if (!mission) return;
  if (state === 'flight') {
    readInput();
    if (warp > mission.maxWarp()) warp = mission.maxWarp();
    acc += dt * warp;
    let n = 0;
    while (acc >= DT && n < 48 && !mission.pendingChoice) { if (opt.auto || watch) crewFlies(); mission.step(DT); acc -= DT; n++; }
    if (mission.pendingChoice) { acc = 0; if (opt.auto || demoOn) mission.choose(opt.pick); else choiceScreen(); }
    if (n === 48) acc = 0;
    const evs = mission.world.events.splice(0);
    if (evs.length) onEvents(evs);
    sound.setDrive(mission.player.throttle, mission.playerCraft === 'fighter', mission.player.ctl && mission.player.ctl.boostOn);
    // the score tightens while raiders are close and still fighting
    let danger = 0; const pp = mission.player.pos;
    for (const e of mission.raiders) if (e.alive && !e.hidden && e.state !== 'flee') { const d = Math.hypot(e.pos[0] - pp[0], e.pos[1] - pp[1], e.pos[2] - pp[2]); danger = Math.max(danger, d < 8000 ? 1 : d < 40000 ? 0.5 : 0.2); }
    sound.setMood(danger);
    if (demoOn) warp = danger ? 1 : Math.min(4, mission.maxWarp());       // the quiet stretches go by faster
    if (mission.phase === 'done') { if (!doneAt) doneAt = now + 3500; else if (now > doneAt) { doneAt = 0; if (demoOn) demo(demoAt + 1); else debrief(mission.result); } }
  } else if (state === 'title' || state === 'briefing') {
    if (mission.station && mission.station.spin !== undefined) mission.station.spin += dt * 0.105;
    mission.world.step(Math.min(dt, 0.05));
    mission.world.events.length = 0;
    sound.calm();
    if (state === 'title' && now - idleSince > IDLE_DEMO * 1000 && Q.get('demo') !== '0') demo();
    const sm = document.getElementById('sitmap'); if (sm && mapInfo) drawMap(sm, { ...mapInfo, t: now / 1000 });
    const lv = document.getElementById('live');
    if (lv && now - liveAt > 500) { liveAt = now; lv.innerHTML = liveHtml(liveNumbers(mission)); }
  }
  view.frame(mission, dt, { title: state === 'title' || state === 'briefing' || state === 'debrief' });
  view.setOrigin(mission.player.pos);
  if (state === 'flight' || state === 'paused' || state === 'choice') { hud.draw({ mission, view, mouse, now, warp, mapMode }); if (mapMode) hud.mapLabels({ mission, view }); }
  else hud.g.clearRect(0, 0, hud.cv.width, hud.cv.height);
}

try {
  view = new View(gl, { quality: opt.quality });
  hud = new Hud(flightEl, $('#hud'));
  window.__np = { get camp() { return camp; }, MISSIONS, get mission() { return mission; }, get state() { return state; }, get warp() { return warp; }, view, sound, opt, begin, skip, setWarp: w => { warp = w; } };
  if (opt.start === 'flight') { camp = newCampaign(); for (const kv of (Q.get('flags') || '').split(',').filter(Boolean)) { const [k, v] = kv.split(':'); camp.flags[k] = v === 'true' ? true : v === 'false' ? false : v; } begin(MISSIONS.find(m => m.id === opt.mission) || MISSIONS[0]); } else if (Q.get('demo') === '1') demo(); else if (shouldShowWhatsNew(location.search, localStorage)) whatsNewScreen(titleScreen, { onLaunch: true }); else titleScreen();
  last = performance.now();
  requestAnimationFrame(frame);
} catch (e) { console.error(e); fatal(e); }
