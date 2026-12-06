// The Noah Protocol: the candidate lists and how a lift is loaded from them. Demo defaults (status 'default'):
// ex-uno.com says the protocol drew up lists before the Advent of Utu and revised them, and nothing about their
// make-up. Three lists here, and three loading orders the player chooses between, each with its own cost.
export const LISTS = Object.freeze([
  { id: 'A', name: 'List A', title: 'Essential skills', start: 90000,
    blurb: 'Engineers, doctors, growers, pilots: people the Remnant cannot do without.' },
  { id: 'B', name: 'List B', title: 'Households of List A', start: 144000,
    blurb: 'Partners, children and parents of List A. About 1.6 for every List A name.' },
  { id: 'C', name: 'List C', title: 'Ballot', start: 186000,
    blurb: 'Drawn by lot from the general population, as the protocol promised.' },
]);
export const DEPENDANTS_PER_A = 1.6;

export const POLICIES = Object.freeze([
  { id: 'skills', name: 'Skills first', blurb: 'List A, then B, then C. Most capability per seat; splits households.' },
  { id: 'households', name: 'Whole households', blurb: 'List A with their households (1 : 1.6), then C. Fewer skills aboard.' },
  { id: 'ballot', name: 'Honour the ballot', blurb: 'One seat in three for List C on every lift; the rest as Whole households.' },
]);

/** Pure: how many from each list a lift of `seats` takes under `policy`, given what is left in `pools`. */
export function loadPlan(seats, policy, pools) {
  const left = { ...pools }, out = { A: 0, B: 0, C: 0 };
  const take = (id, n) => { const k = Math.max(0, Math.min(left[id], Math.floor(n))); left[id] -= k; out[id] += k; return k; };
  let free = seats;
  if (policy === 'ballot') free -= take('C', Math.ceil(seats / 3));
  if (policy === 'households' || policy === 'ballot') {
    const unit = 1 + DEPENDANTS_PER_A;
    const a = take('A', Math.min(left.A, Math.floor(free / unit)));
    free -= a;
    free -= take('B', Math.min(free, Math.round(a * DEPENDANTS_PER_A)));
    free -= take('B', free);   // households whose List A member already left
    free -= take('C', free);
    free -= take('A', free);
  } else {
    free -= take('A', free); free -= take('B', free); free -= take('C', free);
  }
  return out;
}

/** Pure: the end-of-game reading of what the choices cost. */
export function listOutcome(saved) {
  const a = saved.A || 0, b = saved.B || 0, c = saved.C || 0;
  const leftBehind = Math.max(0, Math.round(a * DEPENDANTS_PER_A - b));
  return { saved: a + b + c, skills: a, dependantsLeftBehind: leftBehind, ballot: c };
}
