// The Noah Protocol, dossier desk: the demo tour. About a minute, for someone who wants to see what the game is
// before playing it. As in Starwright's demo tour, it is not a slide show: it drives the real desk with real state.
// The cases are the ones the seed deals, the record check is a real check, the lift flies in a real window, and the
// months that follow are a whole run played by a simple stand-in officer, shown in seconds, ending on the real end
// report. Captions say what is on screen.
//
// The tour runs on a throw-away desk in memory. The saved run, the past runs and the practice flag on this browser
// are not read into it and are never written while it runs (desk-app.js keeps that promise; the browser check tests it).
//
//   DEMO_SEED          the run the tour shows (chosen so the second case hides something a check finds)
//   DEMO_STEPS         the steps in order: { id, secs, text(ctx), enter?(ctx), done?(ctx) }
//                      a step ends after secs seconds, or as soon as done(ctx) is true (then secs is the longest wait)
//   ctx = { d, phone, mark, press(what), open(id), setTab(id), run(minutesPerSecond), lapse(on) }
//          press('check') or press(optionId): show the button being pressed, then do it
//   demoCases(d)       -> { plain, hiding }  the two cases the tour decides by hand
//   demoPick(d, dos)   -> option id          the stand-in officer for the months shown in seconds
//   demoAnswer(card)   -> option id          and its answer to a card (the first choice; guidance flies approaches)
//   DEMO_LAPSE_MIN     game minutes per real second while the months go by
import { GAME_END, isoToMin } from '../../core/time.js';
import { pending } from '../core/desk.js';

export const DEMO_SEED = 52;
const DEMO_LAPSE_SECS = 20;                         // the months from January to August, on the page
export const DEMO_LAPSE_MIN = Math.round((GAME_END - isoToMin('2097-01-04T00:00:00Z')) / DEMO_LAPSE_SECS);
const DEMO_LINE = 8;                                // the stand-in approves while fewer than this many wait in line

const demoTakes = o => o.take.length > 0;
const demoClean = o => !(o.fx && o.fx.corruption);

/** The two cases the tour decides by hand: one to approve, and one worth a record check (hiding something if any is). */
export function demoCases(d) {
  const open = pending(d).filter(x => !x.noSeat);
  const hiding = open.find(x => x.hidden && !x.checked) || open[1] || open[0] || null;
  const plain = open.find(x => x !== hiding && !x.hidden) || open.find(x => x !== hiding) || null;
  return { plain, hiding };
}

/** The stand-in officer: approve everyone in a case while the line is short, never for gold or favours; else deny. */
export function demoPick(d, dos) {
  const last = dos.options[dos.options.length - 1];
  if (dos.noSeat) return last.id;
  if (dos.checked && dos.hidden) return last.id;
  const yes = dos.options.find(o => demoTakes(o) && demoClean(o));
  return yes && d.queue.length < DEMO_LINE ? yes.id : (dos.options.filter(o => !demoTakes(o) && demoClean(o)).pop() || last).id;
}

export function demoAnswer(card) { return card.kind === 'approach' ? 'guidance' : card.options[0].id; }

const DEMO_APRIL = isoToMin('2097-03-20T00:00:00Z'), DEMO_JULY = isoToMin('2097-06-08T00:00:00Z');
const demoLaunched = d => d.departures.filter(x => x.status !== 'scheduled' && x.status !== 'scrubbed' && x.aboard.length).length;

export const DEMO_STEPS = [
  {
    id: 'intro', secs: 6,
    enter: ctx => { ctx.setTab('desk'); const c = demoCases(ctx.d); ctx.mark.plain = c.plain && c.plain.id; ctx.mark.hiding = c.hiding && c.hiding.id; if (ctx.mark.plain) ctx.open(ctx.mark.plain); },
    text: () => 'Kourou, January 2097. Earth ends on 10 August, and there are not enough seats. You are the review officer: the lists settle most names, and the hard cases come to your desk.',
  },
  {
    id: 'read', secs: 6,
    text: () => 'Every case is a person or a household. Approve, and they join the line for a seat on a lift. Deny, and they stay. Every decision is final.',
  },
  {
    id: 'approve', secs: 4,
    enter: ctx => { const x = ctx.d.dossiers.find(y => y.id === ctx.mark.plain && y.status === 'pending'); if (x) ctx.press((x.options.find(o => demoTakes(o) && demoClean(o)) || x.options[0]).id); },
    text: () => 'Approved. They are in the line now, waiting for a lift with room.',
  },
  {
    id: 'check', secs: 7,
    enter: ctx => { const x = ctx.d.dossiers.find(y => y.id === ctx.mark.hiding && y.status === 'pending'); if (x) { ctx.open(x.id); if (!x.checked) ctx.press('check'); } },
    text: () => 'When a form looks too good, check the record. A check costs six hours of a clock that never gives time back, and it can find what a form hides.',
  },
  {
    id: 'decide', secs: 6,
    enter: ctx => { const x = ctx.d.dossiers.find(y => y.id === ctx.mark.hiding && y.status === 'pending'); if (x) { ctx.mark.found = !!(x.checked && x.hidden); ctx.press(demoPick(ctx.d, x), 2.6); } },
    text: ctx => (ctx.mark.found
      ? 'This check found something. You may still approve: a forger can be useful, and a sick man can fly in quarantine. The demo denies.'
      : 'This record agrees with the form. The demo approves.'),
  },
  {
    id: 'lifts', secs: 14,
    enter: ctx => { ctx.setTab('line'); ctx.mark.launched = demoLaunched(ctx.d); ctx.run(420); },
    text: () => 'You do not choose how many seats there are. Each lift flies in a real launch window to a fleet ship, worked out from orbital mechanics, and its seats come from the fuel that window leaves spare.',
    done: ctx => demoLaunched(ctx.d) > ctx.mark.launched,
  },
  {
    id: 'lapse', secs: DEMO_LAPSE_SECS + 10,
    enter: ctx => { ctx.setTab('log'); ctx.lapse(true); },
    text: ctx => (ctx.d.t < DEMO_APRIL
      ? 'A run takes about 45 minutes. Here are its seven months in seconds, with a stand-in officer answering every case: watch the date, the tally and the exposure meter.'
      : ctx.d.t < DEMO_JULY
        ? 'Choices come back: the guard you turned away, the favour you took, the family you split. Storms, debris and the Apex War scrub lifts, and the town must not learn too much.'
        : 'By July and August the fleet ships are leaving, one by one, and seats grow scarce. Now and then you may fly a lift\'s last approach yourself.'),
    done: ctx => ctx.d.ended,
  },
  { id: 'end', secs: Infinity, text: () => 'Every run ends with a report of who reached the fleet, who did not, and what kind of officer you were.' },
];
