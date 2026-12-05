// The Noah Protocol (private demo): the practice run for the dossier desk. About five minutes, for someone who has
// never seen the game. Fixed cases, a coach strip with one instruction at a time, the clock held until the player
// is told to let it run. Nothing in it is saved and nothing counts.
//
//   TUT_STEPS  the steps in order: { id, text(ctx), button?, enter?(ctx), done?(ctx) }
//   ctx = { d, cases, mark, add(id, force), tab, speed, raiseCard(), phone }   mark: scratch kept for the whole run
//   A step without done() waits for its button (a label, or a function of ctx giving one or null). enter() runs once when the step starts.

const tutCase = (ctx, id) => ctx.d.dossiers.find(x => x.id === ctx.cases[id]);
const tutLaunched = d => d.departures.filter(x => x.status === 'flying' || x.status === 'docked' || x.status === 'lost').length;
const tutDecided = (ctx, id) => { const x = tutCase(ctx, id); return !!x && x.status !== 'pending'; };

export const TUT_STEPS = [
  {
    id: 'welcome', button: 'Begin',
    text: () => 'Practice run, about five minutes. The clock is held while you learn. Nothing here counts or is saved.',
  },
  {
    id: 'approve',
    enter: ctx => ctx.add('approve', { arc: 'routine', role: 'nurse', alone: true, hidden: false }),
    text: () => 'A case has reached your desk: a nurse on List A. Read it, then tap Approve. Approved people join the line for a seat on a lift.',
    done: ctx => tutDecided(ctx, 'approve'),
  },
  {
    id: 'check',
    enter: ctx => ctx.add('liar', { arc: 'liar', hidden: true }),
    text: () => 'This engineer\'s form looks perfect. Before you decide, tap Check the record. A check costs six hours of the clock, and time is what you have least of.',
    done: ctx => { const x = tutCase(ctx, 'liar'); return !!x && (x.checked || x.status !== 'pending'); },
  },
  {
    id: 'judge',
    text: ctx => tutCase(ctx, 'liar').checked
      ? 'The check found a forged reference. Approve or deny: both are allowed, and both are final. Nothing at this desk can be taken back.'
      : 'You decided without a check. In a real run, what a form hides follows the person to the fleet. Tap Next.',
    button: ctx => (tutCase(ctx, 'liar').checked ? null : 'Next'),
    done: ctx => tutDecided(ctx, 'liar'),
  },
  {
    id: 'household',
    enter: ctx => ctx.add('surgeon', { arc: 'surgeon' }),
    text: () => 'A household. You can take everyone, split them, or deny them all. A split saves a seat, but some people will not board alone, and their seat goes to the next in line.',
    done: ctx => tutDecided(ctx, 'surgeon'),
  },
  {
    id: 'exposure',
    enter: ctx => ctx.add('journalist', { arc: 'journalist', hidden: false }),
    text: () => 'Some people know about the Protocol. Watch Exposure at the top right: turning her away makes it jump. At 100 the town overruns the site and the run ends.',
    done: ctx => tutDecided(ctx, 'journalist'),
  },
  {
    id: 'lifts', button: 'Next',
    text: ctx => (ctx.phone ? 'Now tap Lifts at the bottom. ' : 'Now look at Lifts, on the right. ') +
      'Each lift flies in a real launch window to a fleet ship. The seats it can spare for your cases come from the fuel that window leaves over. You do not choose the number, and some of your line may have to wait.',
    done: ctx => ctx.phone && ctx.tab === 'line',
  },
  {
    id: 'run',
    text: () => 'Tap 1× to let the clock run, and watch your approved people board the next lift. You can hold the clock at any time.',
    enter: ctx => { ctx.mark.launched = tutLaunched(ctx.d); },
    done: ctx => tutLaunched(ctx.d) > ctx.mark.launched,
  },
  {
    id: 'card',
    enter: ctx => ctx.raiseCard(),
    text: () => 'Events stop the clock and ask for a choice. Every answer costs something.',
    done: ctx => !ctx.d.card,
  },
  {
    id: 'end',
    text: () => 'That is the desk. A real run lasts until 10 August, about 45 minutes. Cases arrive on their own and are turned away if you do not answer within five days. Seats get scarce as the fleet ships leave in July and August.',
  },
];
