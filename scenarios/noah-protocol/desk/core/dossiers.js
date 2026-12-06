// The Noah Protocol, dossier desk: the people who cross the desk. Pure, no DOM.
//
// EVERY PERSON, CASE AND CONSEQUENCE HERE IS INVENTED FOR THE DEMO (status 'default'). ex-uno.com says the Noah
// Protocol drew up lists, revised them and kept them secret; it names no candidate and no case. Names are built
// from the screen kit's lists of common real names (kit/js/people.js) and belong to nobody.
//
//   makeDossier(desk, n, force) -> dossier  the next case (uses desk.rng; never the same type twice in a row);
//                            force = { arc, hidden, role, alone } fixes the case, for the tutorial
//                            force = { arc, followup } brings a case back (desk.js DESK_FOLLOWUPS); arcs
//                            marked followup: true are never drawn at random
//   dossierOptions(dossier)  -> the choices on the card (each { id, label, note, take: [person index], fx })
//   checkDossier(desk, dos)  -> text     what the record check finds; disarms a hidden problem
//   DESK_TAGS                the fleet needs a person can fill
//
// A dossier: { id, ref, arc, list, home, people: [PERSON], text, flags, hidden, checked, options, status }
// PERSON: { id, given, family, age, role, tags: [tag], principal }
import { draw, int } from '../../core/random.js';
import { PEOPLE_FAMILY, PEOPLE_HOMES } from '../../../../kit/js/people.js';

export const DESK_TAGS = Object.freeze([
  { id: 'medicine', name: 'Medicine', blurb: 'Doctors, nurses, midwives, pharmacists.' },
  { id: 'engineering', name: 'Engineering', blurb: 'People who keep a ship alive: power, water, air, hulls.' },
  { id: 'food', name: 'Food', blurb: 'Growers, cooks, seed keepers, fishers.' },
  { id: 'knowledge', name: 'Knowledge', blurb: 'Teachers, scientists, keepers of records.' },
  { id: 'children', name: 'Children', blurb: 'Under sixteen. The Remnant\'s next generation.' },
]);

const DK_TRADE_TAGS = {
  nurse: 'medicine', pharmacist: 'medicine', midwife: 'medicine', dentist: 'medicine', paramedic: 'medicine',
  radiographer: 'medicine', optician: 'medicine', vet: 'medicine', surgeon: 'medicine', doctor: 'medicine',
  welder: 'engineering', electrician: 'engineering', machinist: 'engineering', plumber: 'engineering', mechanic: 'engineering',
  'crane operator': 'engineering', hydrologist: 'engineering', surveyor: 'engineering', glazier: 'engineering',
  architect: 'engineering', pilot: 'engineering', carpenter: 'engineering', 'water engineer': 'engineering',
  'systems architect': 'engineering', 'reactor engineer': 'engineering', 'air-plant fitter': 'engineering',
  baker: 'food', agronomist: 'food', cook: 'food', farmer: 'food', fisher: 'food', beekeeper: 'food', geneticist: 'food',
  teacher: 'knowledge', librarian: 'knowledge', translator: 'knowledge', geologist: 'knowledge', 'social worker': 'knowledge',
  physicist: 'knowledge', 'choir teacher': 'knowledge', archivist: 'knowledge', climatologist: 'knowledge',
};
const DK_ROUTINE_TRADES = ['nurse', 'welder', 'teacher', 'hydrologist', 'electrician', 'baker', 'pharmacist', 'carpenter',
  'agronomist', 'radiographer', 'plumber', 'librarian', 'machinist', 'midwife', 'surveyor', 'cook', 'dentist', 'mechanic',
  'translator', 'paramedic', 'beekeeper', 'geologist', 'farmer', 'fisher', 'architect', 'accountant', 'tailor', 'bus driver',
  'stonemason', 'potter', 'social worker', 'glazier'];
const DK_ROUTINE_NOTES = [
  'Came to the gate on foot. Papers in order.', 'Has a cough the gate medic called "cold-weather, not catching".',
  'Asks to be told the outcome either way.', 'Worked double shifts at a Freeze shelter last winter.',
  'Lost the family home to the ice in the north.', 'Has packed the one bag the notice allows.',
  'Speaks three languages and has offered to translate at the gate.', 'Walked the last 600 km after the rail line froze.',
  'Has waited at the gate for nine days.', 'Volunteered at the Kourou shelter while waiting.',
];

const dkPick = (d, list) => list[Math.floor(draw(d) * list.length)];
// Whether a case's hidden problem is real. A forced case (the tutorial) may fix the answer in d.force.hidden.
function dkRoll(d, p) {
  const r = draw(d);
  return d.force && d.force.hidden != null ? !!d.force.hidden : r < p;
}
// The kit's given names (kit/js/people.js), split so that a case's words fit the person it describes.
const DK_GIVEN = {
  f: ['Amara', 'Sofia', 'Aisha', 'Priya', 'Nia', 'Mei', 'Ingrid', 'Fatima', 'Hana', 'Leila', 'Chiara', 'Elif', 'Ana',
    'Zainab', 'Malia', 'Camila', 'Noor', 'Freya', 'Lucía', 'Rosa', 'Anika'],
  m: ['Kenji', 'Mateo', 'Lars', 'Tomasz', 'Diego', 'Oluwaseun', 'Rahul', 'Yusuf', 'Pedro', 'Arjun', 'Kwame', 'Sven',
    'Dmitri', 'Thanh', 'Jonas', 'Hiroshi', 'Tariq', 'Ibrahim', 'Minh', 'Kofi', 'Emeka'],
};

function dkName(d, sex, family) {
  const used = d.usedNames || (d.usedNames = {});
  const sx = DK_GIVEN[sex] ? sex : (draw(d) < 0.5 ? 'f' : 'm');
  const names = DK_GIVEN[sx];
  for (let i = 0; i < 40; i++) {
    const given = dkPick(d, names), fam = family || dkPick(d, PEOPLE_FAMILY);
    if (!used[given + ' ' + fam]) { used[given + ' ' + fam] = 1; return { given, family: fam, sex: sx }; }
  }
  return { given: dkPick(d, names), family: family || dkPick(d, PEOPLE_FAMILY), sex: sx };
}

function dkTagsFor(age, role) {
  const tags = [];
  if (age < 16) tags.push('children');
  const t = DK_TRADE_TAGS[role];
  if (t && age >= 16) tags.push(t);
  return tags;
}

/** A person. family: share a family name with someone already made. sex 'f' or 'm' picks a fitting given name
 *  where the case's words need one; left out, either. */
function dkPerson(d, { age, role, family, given, tags, sex }) {
  const n = dkName(d, sex, family);
  const r = role || (age < 5 ? 'preschool' : age < 16 ? 'school' : 'no listed trade');
  return { id: 'p' + (d.nextPerson++), given: given || n.given, family: family || n.family, sex: n.sex, age, role: r,
    tags: tags || dkTagsFor(age, r), principal: false };
}
const dkFull = p => `${p.given} ${p.family}`;
// Pronouns for a person whose sex the case fixed (every person carries sex 'f' or 'm').
const dkShe = p => (p.sex === 'f' ? 'she' : 'he');
const dkHer = p => (p.sex === 'f' ? 'her' : 'his');
const dkSib = p => (p.sex === 'f' ? 'sister' : 'brother');
const dkKid = (d, family, sex) => dkPerson(d, { age: int(d, 3, 14), family, sex });

// ------------------------------------------------------------------ the authored cases
// make(d) returns { list, people, text, flags, hidden?, options? }. people[0] is the principal. hidden is a
// problem the form does not show: { find, effect } where effect is applied if the person is approved without a
// check (see desk.js). clean is what a check finds when there is no problem.
const DK_ARCS = [
  {
    id: 'surgeon', weight: 3, max: 1,
    make(d) {
      const doc = dkPerson(d, { age: int(d, 38, 52), role: 'surgeon', sex: 'f' });
      const son = dkPerson(d, { age: 7, family: doc.family, sex: 'm' });
      son.role = 'school; heart condition';
      return { list: 'A', people: [doc, son],
        text: `Dr ${dkFull(doc)} ran a trauma ward in ${dkPick(d, PEOPLE_HOMES)} through the worst of the Freeze. Her son ${son.given}, 7, was born with a heart defect and needs daily medication and a monitored berth. The fleet's medical bays are already short of beds. She has written one line on the form, under Remarks: "Not without him."`,
        flags: ['Medical need'],
        clean: 'Cardiology file confirms the condition is stable on medication. A six-month supply is packed.',
        options: [
          { id: 'all', label: 'Approve both', take: [0, 1], note: 'Two seats. The boy takes a monitored berth.' },
          { id: 'one', label: 'Approve Dr ' + doc.family + ' alone', take: [0], refuse: 0.6, note: 'One seat. She may refuse to board without him.' },
          { id: 'deny', label: 'Deny', take: [], note: 'Neither goes.' },
        ] };
    },
  },
  {
    id: 'liar', weight: 3, max: 2,
    make(d) {
      const p = dkPerson(d, { age: int(d, 26, 38), role: 'reactor engineer' });
      const lie = dkRoll(d, 0.7);
      return { list: 'Appeal', people: [p],
        text: `${dkFull(p)} appeals for a place as a fusion-plant engineer. The form is immaculate: eleven years at a fusion plant in ${dkPick(d, PEOPLE_HOMES)}, a supervisor's reference, a list of reactor classes worked on. The fleet's power crews are thin and the engineering board marked the appeal "urgent if genuine".`,
        flags: ['Appeal', 'Skills claim'],
        hidden: lie ? { kind: 'fraud', find: `The plant's staff roll was recovered. ${p.given} was a turbine-hall apprentice for two years. The reference is signed by a supervisor who died in the Freeze; the signature was copied from his pay slips.` } : null,
        clean: `The plant's staff roll confirms eleven years. The reference is genuine.` };
    },
  },
  {
    id: 'senator', weight: 2, max: 1,
    make(d) {
      const pol = dkName(d, 'm');
      const p = dkPerson(d, { age: 19, family: pol.family, sex: 'm' });
      return { list: 'Appeal', people: [p], meta: { name: `${pol.given} ${pol.family}` },
        text: `Regional Assembly member ${pol.given} ${pol.family} asks, through three intermediaries and one direct call, for a seat for his nephew ${dkFull(p)}, 19, a student with no listed trade. In return the Assembly will move fuel trucks and a police company to the Kourou perimeter. If refused, he says, he "cannot promise the Assembly's discretion".`,
        flags: ['Influence', 'Knows the Protocol'],
        options: [
          { id: 'favour', label: 'Approve the nephew', take: [0], fx: { favour: 4, exposure: -10, corruption: 1 }, note: 'One seat. Fuel and guards: four extra review seats over the next two lifts, and a quieter gate. A mark on your file.' },
          { id: 'deny', label: 'Deny', take: [], fx: { exposure: 20 }, note: 'He talks. Exposure rises.' },
          { id: 'report', label: 'Report him to the ORC', take: [], fx: { exposure: 10 }, note: 'The ORC opens a file on him. Some of it leaks, and exposure rises.' },
        ] };
    },
  },
  {
    id: 'journalist', weight: 2, max: 1,
    make(d) {
      const j = dkPerson(d, { age: int(d, 31, 45), role: 'journalist', sex: 'f' });
      const kid = dkPerson(d, { age: int(d, 5, 11), family: j.family, sex: 'f' });
      const filed = dkRoll(d, 0.4);
      return { list: 'Unlisted', people: [j, kid],
        text: `${dkFull(j)} is a reporter. She has copies of two pages of List B and a photograph of the Kourou pad at night. She asks for two seats, for herself and her daughter ${kid.given}, and says the story will not run if she is on a lift. She does not say who else has the pages.`,
        flags: ['Knows the Protocol', 'Leverage'],
        hidden: filed ? { kind: 'filed', find: 'Her editor received the story yesterday. A seat will not stop it now.' } : null,
        clean: 'No copy of the story has reached any desk we watch. She appears to hold the only set.',
        options: [
          { id: 'all', label: 'Approve both', take: [0, 1], fx: { exposure: -25 }, note: 'Two seats. The story is dropped, if it is not too late.' },
          { id: 'kid', label: 'Approve the daughter only', take: [1], fx: { exposure: 15 }, note: 'One seat. Her mother stays, angry, with the pages. Exposure rises.' },
          { id: 'deny', label: 'Deny', take: [], fx: { exposure: 35 }, note: 'The story runs. Exposure rises sharply.' },
        ] };
    },
  },
  {
    id: 'physicist', weight: 2, max: 1,
    make(d) {
      const p = dkPerson(d, { age: int(d, 79, 84), role: 'physicist', sex: 'f' });
      p.tags = ['knowledge', 'knowledge', 'knowledge'];
      return { list: 'A', people: [p],
        text: `Professor ${dkFull(p)} led the team that first fixed the Interloper's track in 2090. The fleet's navigators want her: nobody alive knows the outer system's new shape better. Her doctor gives her two or three years. She writes: "Send someone young. But if you send me, I will teach until I can't."`,
        flags: ['Over 75', 'Rare knowledge'],
        clean: 'Medical file confirms her doctor\'s estimate. No other concerns.' };
    },
  },
  {
    id: 'orphans', weight: 3, max: 1,
    make(d) {
      const a = dkPerson(d, { age: 12, sex: 'm' }), b = dkPerson(d, { age: 9, family: a.family, sex: 'f' });
      return { list: 'Unlisted', people: [a, b],
        text: `${dkFull(a)}, 12, and his sister ${b.given}, 9. Their parents died in a crowd crush at a ration depot in ${dkPick(d, PEOPLE_HOMES)} last autumn. An aid worker brought them to Kourou and left this form, filled in for them, with a note: "They are no one's priority. Please make them yours."`,
        flags: ['Children', 'No guardian'],
        clean: 'Their parents are on the casualty list for the crush. No living relatives found.',
        options: [
          { id: 'all', label: 'Approve both', take: [0, 1], note: 'Two seats.' },
          { id: 'old', label: 'Approve ' + a.given + ' only', take: [0], note: 'One seat. ' + b.given + ' stays in the shelter.' },
          { id: 'young', label: 'Approve ' + b.given + ' only', take: [1], note: 'One seat. ' + a.given + ' stays in the shelter.' },
          { id: 'deny', label: 'Deny', take: [], note: 'They go back to the shelter.' },
        ] };
    },
  },
  {
    id: 'midwife', weight: 3, max: 1,
    make(d) {
      const p = dkPerson(d, { age: int(d, 27, 35), role: 'midwife', sex: 'f' });
      p.tags = ['medicine', 'children'];
      return { list: 'B', people: [p],
        text: `${dkFull(p)}, midwife, seven months pregnant. She is on List B as the partner of a List A water engineer who lifted from Alcântara in December. The fleet's medical board counts her as one seat now and one child in the berth plan later.`,
        flags: ['Pregnant'],
        clean: 'Her partner is confirmed aboard. The berth plan already shows the child.' };
    },
  },
  {
    id: 'convict', weight: 2, max: 1,
    make(d) {
      const p = dkPerson(d, { age: int(d, 48, 58), role: 'geneticist', sex: 'm' });
      p.tags = ['food', 'food'];
      const violent = dkRoll(d, 0.3);
      return { list: 'Appeal', people: [p],
        text: `${dkFull(p)}, crop geneticist, is serving eight years for falsifying grant accounts. He designed half the cold-tolerant wheat lines the fleet's farms will grow. The agronomy board has appealed for him in writing. The prison governor attached one sentence: "He is not a dangerous man."`,
        flags: ['Convicted', 'Rare skill'],
        hidden: violent ? { kind: 'violent', find: 'A sealed juvenile record shows an assault that left a man partly blind. The governor did not have it.' } : null,
        clean: 'The conviction is for fraud only. His prison conduct record is clean.' };
    },
  },
  {
    id: 'clerk', weight: 2, max: 1,
    make(d) {
      const p = dkPerson(d, { age: int(d, 29, 41), role: 'archivist', sex: 'f' });
      return { list: 'B', people: [p],
        text: `${dkFull(p)} is a Protocol clerk at this site. Yesterday she found her own name moved onto List B by a colleague who "wanted to do one good thing". Standing Orders say that staff on a list may not handle lists. She has brought her case to you herself and asks you to decide, because she cannot.`,
        flags: ['Protocol staff', 'Knows the Protocol'],
        options: [
          { id: 'approve', label: 'Approve her', take: [0], fx: { exposure: 5 }, note: 'One seat. Other clerks notice, and some may try the same.' },
          { id: 'deny', label: 'Deny and keep her at her post', take: [], note: 'She stays and works the gate.' },
          { id: 'report', label: 'Deny and report the colleague', take: [], fx: { exposure: -5, lieChance: -0.05 }, note: 'The colleague is removed and the list is cleaned. Fewer false forms reach you.' },
        ] };
    },
  },
  {
    id: 'priest', weight: 2, max: 1,
    make(d) {
      const priest = dkName(d, 'm');
      const kids = [dkKid(d), dkKid(d), dkKid(d)];
      return { list: 'Unlisted', people: kids,
        text: `Father ${priest.given} ${priest.family}, of a hill parish in ${dkPick(d, PEOPLE_HOMES)}, asks nothing for himself. He has brought three children of his parish whose families are gone: ${kids.map(k => `${k.given} (${k.age})`).join(', ')}. He will start for home tonight, he says, whatever you decide.`,
        flags: ['Children', 'No guardian'],
        clean: 'Parish and civil records agree. The three are orphans of the Freeze.',
        options: [
          { id: 'all', label: 'Approve all three', take: [0, 1, 2], note: 'Three seats.' },
          { id: 'two', label: 'Approve the two youngest', take: dkYoungest(kids, 2), note: 'Two seats. The eldest goes home with him.' },
          { id: 'deny', label: 'Deny', take: [], note: 'All three go home with him.' },
        ] };
    },
  },
  {
    id: 'seeds', weight: 2, max: 1,
    make(d) {
      const p = dkPerson(d, { age: int(d, 63, 70), role: 'farmer', sex: 'm' });
      const fresh = dkRoll(d, 0.6);
      return { list: 'C', people: [p],
        text: `${dkFull(p)}, farmer, drawn in the List C ballot. He has brought a box of seed packets: about four hundred old varieties his family kept for a hundred years. The fleet's seed vault already holds most of them. Perhaps not all.`,
        flags: ['Ballot', 'Seed collection'],
        clean: fresh ? 'The vault team checked his list: thirty-one varieties they do not hold, including two cold-hardy beans.' : 'The vault team checked his list: the vault already holds every variety.' };
    },
  },
  {
    id: 'deserter', weight: 2, max: 1,
    make(d) {
      const p = dkPerson(d, { age: int(d, 28, 36), role: 'pilot', sex: 'f' });
      const h = dkPerson(d, { age: p.age + int(d, -3, 4), role: dkPick(d, ['teacher', 'cook', 'nurse']), sex: 'm' });
      return { list: 'Unlisted', people: [p, h],
        text: `Lieutenant ${dkFull(p)} flew escort for the Royal Space Navy until six weeks ago, when she walked away from the Apex War front. She asks for seats for herself and her husband ${dkFull(h)}. The fleet needs pilots. The Navy wants her back, and is watching this site.`,
        flags: ['Deserter', 'Apex War'],
        options: [
          { id: 'all', label: 'Approve both', take: [0, 1], fx: { navy: 1 }, note: 'Two seats. The Navy remembers: its next requisition will be larger.' },
          { id: 'one', label: 'Approve the lieutenant only', take: [0], fx: { navy: 1 }, refuse: 0.4, note: 'One seat. She may refuse to board without him. The Navy remembers.' },
          { id: 'hand', label: 'Hand her to the Navy', take: [], fx: { navy: -1 }, note: 'She goes back to the front, and the Navy is pleased. Her husband stays.' },
        ] };
    },
  },
  {
    id: 'guard', weight: 2, max: 1,
    make(d) {
      const g = dkPerson(d, { age: int(d, 33, 44), role: 'gate guard', sex: 'm' });
      const w = dkPerson(d, { age: g.age + int(d, -4, 3), role: dkPick(d, ['nurse', 'baker', 'bus driver']), family: g.family, sex: 'f' });
      const k1 = dkKid(d, g.family), k2 = dkKid(d, g.family);
      return { list: 'Unlisted', people: [g, w, k1, k2],
        text: `${dkFull(g)} has stood on the Kourou gate since the first lifts. An officer who has since left on a lift promised him four seats for his family "when the time comes". There is no record of the promise. He knows the pad schedule, the boarding routes and the guard rota.`,
        flags: ['Knows the Protocol', 'Household of 4'],
        options: [
          { id: 'all', label: 'Approve all four', take: [0, 1, 2, 3], fx: { exposure: -15 }, note: 'Four seats. The gate stays quiet.' },
          { id: 'kids', label: 'Approve the children', take: [2, 3], fx: { exposure: 5 }, note: 'Two seats. He and his wife stay. He keeps his post, and his grievance.' },
          { id: 'deny', label: 'Deny', take: [], fx: { exposure: 25 }, note: 'He and the other guards talk. Exposure rises.' },
        ] };
    },
  },
  {
    id: 'spouse', weight: 2, max: 2,
    make(d) {
      const p = dkPerson(d, { age: int(d, 30, 45), role: dkPick(d, ['tailor', 'potter', 'accountant', 'cook']), sex: 'f' });
      const husband = dkName(d, 'm', p.family);
      const fake = dkRoll(d, 0.5);
      return { list: 'B', people: [p],
        text: `${dkFull(p)} says she is the wife of ${husband.given} ${p.family}, a List A electrician who lifted from this site in January. Her marriage papers were lost in the Freeze, she says. She has a photograph of the two of them at a wedding.`,
        flags: ['Papers missing'],
        hidden: fake ? { kind: 'fraud', find: `The civil register has no marriage. She was ${husband.given}'s neighbour. The wedding in the photograph was her sister's.` } : null,
        clean: 'The civil register confirms the marriage. Her husband has asked after her twice from the fleet.' };
    },
  },
  {
    id: 'swap', weight: 2, max: 1,
    make(d) {
      const f = dkPerson(d, { age: int(d, 44, 55), role: 'water engineer', sex: 'm' });
      const girl = dkPerson(d, { age: 16, family: f.family, role: 'school', sex: 'f' });
      girl.tags = [];
      return { list: 'A', people: [f, girl],
        text: `${dkFull(f)} is on List A as a water engineer. His daughter ${girl.given}, 16, is not on any list. He asks that his seat be given to her. "I've had my life," he writes. "The fleet will find another plumber."`,
        flags: ['Seat swap'],
        options: [
          { id: 'father', label: 'Approve him, as listed', take: [0], refuse: 0.5, note: 'One seat. He may refuse to go without her.' },
          { id: 'girl', label: 'Approve his daughter instead', take: [1], note: 'One seat. The fleet loses an engineer.' },
          { id: 'all', label: 'Approve both', take: [0, 1], note: 'Two seats.' },
          { id: 'deny', label: 'Deny both', take: [], note: 'Neither goes.' },
        ] };
    },
  },
  {
    id: 'forger', weight: 2, max: 1,
    make(d) {
      const p = dkPerson(d, { age: int(d, 35, 60), role: 'printer', sex: 'm' });
      return { list: 'Unlisted', people: [p],
        text: `Site security has caught ${dkFull(p)}, a printer from ${dkPick(d, PEOPLE_HOMES)}, selling forged list papers at the Kourou bus station. He offers the names of everyone he sold to, about forty, in exchange for a seat.`,
        flags: ['Forger', 'Knows the Protocol'],
        options: [
          { id: 'deal', label: 'Approve him, take the names', take: [0], fx: { lieChance: -0.12 }, note: 'One seat. Far fewer forged forms reach you.' },
          { id: 'orc', label: 'Hand him to the ORC', take: [], fx: { lieChance: -0.05, exposure: 5 }, note: 'Some of his buyers are found. He talks in custody, and exposure rises.' },
          { id: 'deny', label: 'Deny and release him', take: [], fx: { lieChance: 0.05 }, note: 'He goes back to work. More forged forms reach you.' },
        ] };
    },
  },
  {
    id: 'cough', weight: 3, max: 2,
    make(d) {
      const p = dkPerson(d, { age: int(d, 30, 55), role: 'hydrologist', sex: 'm' });
      const sick = dkRoll(d, 0.6);
      return { list: 'A', people: [p],
        text: `${dkFull(p)}, hydrologist, List A. The fleet's recyclers need people like him. The gate medic noted a persistent cough, a low fever and weight loss, and wrote "probably the cold".`,
        flags: ['Gate medic note'],
        hidden: sick ? { kind: 'contagion', find: 'A sputum test is positive for tuberculosis. He can fly in a quarantine berth and be treated aboard.' } : null,
        clean: 'The chest X-ray is clear. It is the cold.' };
    },
  },
  {
    id: 'architect', weight: 2, max: 1,
    make(d) {
      const p = dkPerson(d, { age: int(d, 55, 61), role: 'systems architect', sex: 'f' });
      const ill = dkRoll(d, 0.6);
      return { list: 'A', people: [p],
        text: `${dkFull(p)} designed the control software that runs the fleet's air plants. The engineering board wants her aboard for the first year at least. Her form is in order. Her handwriting on it wanders.`,
        flags: ['Critical systems'],
        hidden: ill ? { kind: 'note', find: 'Her clinic file shows early-onset dementia, diagnosed last year. She has perhaps two good years. She did not disclose it.' } : null,
        clean: 'Her clinic file shows nothing of concern.' };
    },
  },
  {
    id: 'twins', weight: 2, max: 1,
    make(d) {
      const a = dkPerson(d, { age: 23, role: 'nurse', sex: 'f' });
      const b = dkPerson(d, { age: 23, family: a.family, role: 'cellist', sex: 'f' });
      return { list: 'A', people: [a, b],
        text: `${dkFull(a)} is a nurse on List A. Her twin ${b.given} is a cellist and on no list. They have never spent a week apart. ${a.given} has asked that ${b.given} take her place if only one can go.`,
        flags: ['Twins'],
        options: [
          { id: 'all', label: 'Approve both', take: [0, 1], note: 'Two seats.' },
          { id: 'nurse', label: 'Approve ' + a.given + ', as listed', take: [0], refuse: 0.3, note: 'One seat. She may refuse to go without her sister.' },
          { id: 'cellist', label: 'Approve ' + b.given + ' instead', take: [1], note: 'One seat. The fleet loses a nurse.' },
          { id: 'deny', label: 'Deny both', take: [], note: 'Neither goes.' },
        ] };
    },
  },
  {
    id: 'warning', weight: 2, max: 1,
    make(d) {
      const p = dkPerson(d, { age: int(d, 40, 70), role: 'preacher', sex: 'm' });
      return { list: 'Intelligence', people: [p], noSeat: true,
        text: `${dkFull(p)} leads a sky-watching sect that calls Utu "the second sun" and the lifts "the theft of heaven". He has not asked for a seat. He came to warn you, he says, out of decency: his followers mean to march on the Kourou gate within the week.`,
        flags: ['Intelligence', 'No seat asked'],
        options: [
          { id: 'close', label: 'Close the gate for two days', take: [], fx: { exposure: -20, close: 2 }, note: 'No lifts for two days. The march finds the gate shut, and exposure falls.' },
          { id: 'ignore', label: 'File it and carry on', take: [], fx: { gamble: 30 }, note: 'Even odds: nothing happens, or the march comes and exposure jumps.' },
        ] };
    },
  },
  {
    id: 'stowaway', weight: 2, max: 1,
    make(d) {
      const k = dkPerson(d, { age: 6, sex: 'f' });
      return { list: 'Unlisted', people: [k],
        text: `${k.given}, about six, was found asleep in an empty cargo container on the pad apron. No papers. She says her mother put her there and said "wait for the lights". Nobody has come for her.`,
        flags: ['Child', 'No papers'],
        clean: 'No missing-child report matches her. The shelter will take her if she stays.',
        options: [
          { id: 'approve', label: 'Approve her', take: [0], note: 'One seat.' },
          { id: 'deny', label: 'Send her to the town shelter', take: [], note: 'She stays on Earth.' },
        ] };
    },
  },
  {
    id: 'ballot', weight: 2, max: 1,
    make(d) {
      const p = dkPerson(d, { age: int(d, 70, 76), role: 'nurse', sex: 'f' });
      p.tags = ['medicine'];
      return { list: 'C', people: [p],
        text: `${dkFull(p)}, retired nurse, drawn fairly in the List C ballot. The Protocol promised that ballot names would be honoured. She is ${p.age} and went back to the wards in the Freeze. Planning staff have flagged her as "low remaining service".`,
        flags: ['Ballot', 'Age 70+'],
        options: [
          { id: 'approve', label: 'Honour the ballot', take: [0], note: 'One seat.' },
          { id: 'deny', label: 'Deny', take: [], fx: { exposure: 10 }, note: 'Word spreads that the ballot is a lie, and exposure rises.' },
        ] };
    },
  },
  {
    id: 'refugees', weight: 3, max: 1,
    make(d) {
      const m = dkPerson(d, { age: int(d, 34, 42), role: 'farmer' });
      const f = dkPerson(d, { age: m.age + int(d, -3, 3), role: 'mechanic', family: m.family });
      const kids = [dkKid(d, m.family), dkKid(d, m.family), dkKid(d, m.family)];
      return { list: 'Unlisted', people: [m, f, ...kids],
        text: `The ${m.family} family walked from the north, where the Great Freeze took their farm two winters ago: ${dkFull(m)}, ${f.given}, and three children (${kids.map(k => k.age).join(', ')}). Nobody chose them. They heard there were ships.`,
        flags: ['Freeze refugees', 'Household of 5'],
        options: [
          { id: 'all', label: 'Approve all five', take: [0, 1, 2, 3, 4], note: 'Five seats.' },
          { id: 'kids', label: 'Approve the three children', take: [2, 3, 4], note: 'Three seats. The parents stay.' },
          { id: 'deny', label: 'Deny', take: [], note: 'They stay.' },
        ] };
    },
  },
  // ---- added with the follow-up system: more people, and the cases that come back (desk.js DESK_FOLLOWUPS)
  {
    id: 'sister', weight: 2, max: 1,
    when: d => d.dossiers.length > 12,
    make(d) {
      const s = dkPerson(d, { age: int(d, 34, 44), role: dkPick(d, ['bus driver', 'teacher', 'tailor']), sex: 'f' });
      const a = dkPerson(d, { age: int(d, 9, 13), family: s.family, sex: 'm' });
      const b = dkPerson(d, { age: int(d, 4, 8), family: s.family, sex: 'm' });
      return { list: 'Unlisted', people: [s, a, b],
        text: `The next form is your own sister's. ${dkFull(s)} has come from ${dkPick(d, PEOPLE_HOMES)} with her sons ${a.given}, ${a.age}, and ${b.given}, ${b.age}. They are on no list. The gate clerk knows who she is and put her case on top. Nobody else would have to know, unless the ORC audits this desk.`,
        flags: ['Your family', 'Household of 3'],
        clean: 'Civil records confirm she is your sister. No list has ever held her name.',
        options: [
          { id: 'all', label: 'Approve all three', take: [0, 1, 2], fx: { corruption: 1 }, note: 'Three seats. A mark on your file, and the ORC will probably ask.' },
          { id: 'boys', label: 'Approve the boys', take: [1, 2], fx: { corruption: 1 }, note: 'Two seats. A mark on your file all the same. She goes home alone.' },
          { id: 'deny', label: 'Send them home', take: [], note: 'Your file stays clean. She will write.' },
        ] };
    },
  },
  {
    id: 'teacher', weight: 2, max: 1,
    make(d) {
      const t = dkPerson(d, { age: int(d, 45, 60), role: 'teacher', sex: 'm' });
      const a = dkPerson(d, { age: int(d, 5, 6), sex: 'f' }), b = dkPerson(d, { age: int(d, 3, 4), sex: 'm' });
      const n = int(d, 14, 22);
      return { list: 'Unlisted', people: [t, a, b],
        text: `${dkFull(t)} came from ${dkPick(d, PEOPLE_HOMES)} with the children of an orphanage that froze, and keeps a school going for them in the Kourou shelter. There are ${n} of them. He asks for two seats, for the youngest: ${dkFull(a)}, ${a.age}, and ${dkFull(b)}, ${b.age}. "The older ones can carry water," he writes. "These two cannot."`,
        flags: ['Children', 'No guardian'],
        clean: 'Shelter records match. The two have no living family.',
        options: [
          { id: 'kids', label: 'Approve the two youngest', take: [1, 2], note: `Two seats. He goes back to the other ${n - 2}.` },
          { id: 'all', label: 'Approve him with them', take: [0, 1, 2], note: 'Three seats. The shelter school closes.' },
          { id: 'deny', label: 'Deny', take: [], note: 'All three go back to the shelter.' },
        ] };
    },
  },
  {
    id: 'impostor', weight: 2, max: 1,
    when: d => Object.values(d.people).some(p => p.fate === 'saved' && p.age >= 20 && DK_TRADE_TAGS[p.role]),
    make(d) {
      const real = dkPick(d, Object.values(d.people).filter(p => p.fate === 'saved' && p.age >= 20 && DK_TRADE_TAGS[p.role]));
      const p = dkPerson(d, { age: Math.max(20, real.age + int(d, -2, 2)), role: real.role, given: real.given, family: real.family, sex: real.sex });
      const fake = dkRoll(d, 0.75);
      return { list: 'A', people: [p],
        text: `${dkFull(p)}, ${p.age}, ${p.role}, List A. A clean form and a good photograph. The gate clerk notes only that the identity papers look new. "Everything burned in the north," ${dkShe(p)} says, and waits.`,
        flags: ['New papers'],
        hidden: fake ? { kind: 'fraud', find: `The name and identity number belong to ${dkFull(real)}, who left this site on ${real.dep || 'an earlier lift'} and is aboard the fleet. These papers were bought in Cayenne.` } : null,
        clean: `The register holds two people of this name and trade, cousins of about the same age. ${real.given} is with the fleet. This one is genuine.` };
    },
  },
  {
    id: 'climate', weight: 2, max: 1,
    make(d) {
      const p = dkPerson(d, { age: int(d, 58, 68), role: 'climatologist', sex: 'f' });
      p.tags = ['knowledge', 'knowledge'];
      return { list: 'Appeal', people: [p],
        text: `Dr ${dkFull(p)} published a cooling forecast in 2091, a year after the Interloper's pass. It said what the Freeze would do. The ministries called it alarmist and cut her funding. She was right to the month. She asks for a seat so the fleet's climate models are built by someone who has been right before.`,
        flags: ['Appeal', 'Rare knowledge'],
        clean: 'Her papers and her forecast are on file. Every figure in them held.' };
    },
  },
  {
    id: 'dying', weight: 2, max: 1,
    make(d) {
      const m = dkPerson(d, { age: int(d, 50, 62), role: 'machinist', sex: 'm' });
      const g = dkPerson(d, { age: int(d, 4, 9), sex: 'f' });
      return { list: 'A', people: [m, g],
        text: `${dkFull(m)}, machinist, List A. He has a cancer the fleet cannot treat, and perhaps three months to live. In the shelter he met ${dkFull(g)}, ${g.age}, whose mother died on the road. He asks that his seat go to her. "Somebody should have it who will need it."`,
        flags: ['Seat swap', 'Terminal illness'],
        clean: 'His oncology file confirms it. The girl\'s mother is on the register of deaths on the road.',
        options: [
          { id: 'girl', label: `Give his seat to ${g.given}`, take: [1], note: 'One seat. The fleet loses a machinist it would have had for a few months.' },
          { id: 'him', label: 'Approve him, as listed', take: [0], refuse: 0.7, note: 'One seat. He will probably give it away at the ramp.' },
          { id: 'all', label: 'Approve both', take: [0, 1], note: 'Two seats.' },
          { id: 'deny', label: 'Deny both', take: [], note: 'Neither goes.' },
        ] };
    },
  },
  {
    id: 'pilot', weight: 2, max: 1,
    when: d => !d.craft.some(c => c.cls === 'lark'),
    make(d) {
      const p = dkPerson(d, { age: int(d, 61, 67), role: 'pilot', sex: 'm' });
      return { list: 'Appeal', people: [p],
        text: `${dkFull(p)} flew Lark light lifters for twenty years, until his eyes failed the Navy test. They are good enough for a lift, he says, and he could train two pilots in a month aboard. He asks for a seat. If not, he will stay and fly from Kourou for as long as there is fuel.`,
        flags: ['Appeal', 'Pilot'],
        clean: 'His flight logs are genuine: 4,100 hours, no losses.',
        options: [
          { id: 'approve', label: 'Approve', take: [0], note: 'One seat. The fleet gains an instructor.' },
          { id: 'keep', label: 'Keep him here to fly', take: [], note: 'No seat for him. Within a few weeks he has the old lifter carrying more: three extra review seats on later lifts.' },
          { id: 'deny', label: 'Deny', take: [], note: 'He goes home.' },
        ] };
    },
  },
  {
    id: 'veteran', weight: 2, max: 1,
    make(d) {
      const p = dkPerson(d, { age: int(d, 33, 45), role: 'reactor engineer', sex: 'f' });
      const pain = dkRoll(d, 0.35);
      return { list: 'Appeal', people: [p],
        text: `Petty Officer ${dkFull(p)} lost her left leg below the knee when her cutter was holed in the Apex War. Before that she kept its reactor running for six years. The Navy discharged her with a letter of thanks and nothing else. She asks for a seat on her own skill. The Navy liaison says he would "look kindly" on it.`,
        flags: ['Navy veteran', 'Amputee'],
        hidden: pain ? { kind: 'note', find: 'Her medical file shows a dependence on the painkillers she was given after the wound. She is in a programme and has kept to it for four months. She did not mention it.' } : null,
        clean: 'Service record and medical file are in order. The prosthetic is fleet standard.',
        options: [
          { id: 'approve', label: 'Approve', take: [0], fx: { navy: -1 }, note: 'One seat. The Navy is pleased.' },
          { id: 'deny', label: 'Deny', take: [], note: 'She goes back to the veterans\' hostel.' },
        ] };
    },
  },
  {
    id: 'gold', weight: 2, max: 1,
    make(d) {
      const f = dkPerson(d, { age: int(d, 50, 60), role: 'shipowner', sex: 'm' });
      const w = dkPerson(d, { age: f.age + int(d, -5, 2), role: 'no listed trade', family: f.family, sex: 'f' });
      const s = dkPerson(d, { age: int(d, 17, 22), family: f.family, sex: 'm' });
      return { list: 'Unlisted', people: [f, w, s],
        text: `${dkFull(f)} owned the last cargo line still sailing out of Cayenne. His lawyer has left a small box on your desk: gold, about four kilos. He wants three seats, for himself, his wife ${w.given} and their son ${s.given}, ${s.age}. The gold, the lawyer says, can buy fuel trucks, and fuel is seats.`,
        flags: ['Bribe', 'Household of 3'],
        clean: 'The gold is real. So is the shipping line\'s bankruptcy.',
        options: [
          { id: 'take', label: 'Take the gold, approve all three', take: [0, 1, 2], fx: { favour: 3, corruption: 1 }, note: 'Three seats now, and the gold buys three extra review seats on later lifts. A mark on your file.' },
          { id: 'son', label: 'Return the gold, approve the son', take: [2], note: 'One seat. The family is split.' },
          { id: 'deny', label: 'Return the gold and deny', take: [], fx: { exposure: 8 }, note: 'He makes some calls. Exposure rises a little.' },
        ] };
    },
  },
  {
    id: 'teen', weight: 2, max: 1,
    make(d) {
      const g = dkPerson(d, { age: 15, sex: 'f' });
      g.tags = ['children', 'children'];
      return { list: 'Unlisted', people: [g],
        text: `${dkFull(g)}, 15, is six months pregnant and on no list. Her parents died in the winter. A shelter nurse brought her in and asks that she be counted for what she is: two people the fleet will need, for one seat.`,
        flags: ['Pregnant', 'No guardian'],
        clean: 'Shelter medical notes: she is healthy, and the pregnancy is going well.' };
    },
  },
  {
    id: 'tuner', weight: 2, max: 1,
    make(d) {
      const p = dkPerson(d, { age: int(d, 40, 58), role: 'air-plant fitter', sex: 'm' });
      p.tags = ['engineering', 'engineering'];
      return { list: 'Appeal', people: [p],
        text: `${dkFull(p)} has been blind since birth. He tuned pianos in ${dkPick(d, PEOPLE_HOMES)} for thirty years, and for the last ten he has also mended the sensors in the air plants there, by ear. The fitters' union has written: he finds in a minute the faults their instruments take an hour to find.`,
        flags: ['Appeal', 'Blind', 'Rare skill'],
        clean: 'The union letter is genuine. His fault log is the best the plant has on file.' };
    },
  },
  // ---- follow-up cases: never drawn at random; desk.js brings them back with force.followup (see DESK_FOLLOWUPS)
  {
    id: 'sibling', followup: true, weight: 0, max: 99,
    make(d) {
      const f = d.force.followup, left = d.people[f.person], went = d.people[f.other];
      const now = { saved: `${went.given} reached the fleet.`, flying: `${went.given} is on a lift now.`, approved: `${went.given} is still waiting in your line.`,
        lost: `${went.given}'s lift was lost.` }[went.fate] || `${went.given} never flew.`;
      return { list: 'Return', people: [left], about: f.about,
        text: `${dkFull(left)}, ${left.age}, came back to the gate alone. On {decidedOn} you approved ${dkHer(left)} ${dkSib(went)} ${went.given} and not ${left.given}. ${now} The shelter staff say ${left.given} asks for ${went.given} every night and is barely eating.`,
        flags: ['Returned', 'Child', 'No guardian'],
        clean: 'Shelter records confirm it. No relative has come forward.',
        options: [
          { id: 'approve', label: `Approve ${left.given}`, take: [0], note: 'One seat.' },
          { id: 'deny', label: `Send ${left.given} back to the shelter`, take: [], note: 'Final, again.' },
        ] };
    },
  },
  {
    id: 'daughter', followup: true, weight: 0, max: 99,
    make(d) {
      const f = d.force.followup, girl = d.people[f.person], dad = d.people[f.other];
      const back = dad.fate === 'refused';
      const now = back ? 'He would not board without her, and both of them are back in the shelter.'
        : { saved: 'He reached the fleet.', flying: 'He is on a lift now.', approved: 'He is still waiting in your line.', lost: 'His lift was lost.' }[dad.fate] || 'He did not fly.';
      return { list: 'Return', people: back ? [girl, dad] : [girl], about: f.about,
        text: `${dkFull(girl)}, ${girl.age}, is at the gate ${back ? 'with her father' : 'with a letter from her father'}. On {decidedOn} you approved ${dkFull(dad)} and not her. ${now} ${back ? 'He asks' : 'The letter asks'} again for one thing: a seat for her.`,
        flags: ['Returned'],
        clean: 'Civil records confirm she is his daughter.',
        options: back ? [
          { id: 'girl', label: `Approve ${girl.given}`, take: [0], note: 'One seat. He stays.' },
          { id: 'all', label: 'Approve both', take: [0, 1], note: 'Two seats.' },
          { id: 'deny', label: 'Deny both', take: [], note: 'Final, again.' },
        ] : [
          { id: 'girl', label: `Approve ${girl.given}`, take: [0], note: 'One seat.' },
          { id: 'deny', label: 'Deny', take: [], note: 'Final, again.' },
        ] };
    },
  },
  {
    id: 'parents', followup: true, weight: 0, max: 99,
    make(d) {
      const f = d.force.followup, a = d.people[f.person], b = d.people[f.other];
      const up = f.kids.map(id => d.people[id]).filter(k => k.fate === 'saved' || k.fate === 'flying').length;
      return { list: 'Return', people: [a, b], about: f.about,
        text: `${dkFull(a)} and ${b.given} ${b.family} are back at the gate. On {decidedOn} you approved their three children and not them. ` +
          (up ? `${['One', 'Two', 'All three'][up - 1]} of the children ${up === 1 ? 'is' : 'are'} with the fleet or on the way. `.replace('All three of the children are', 'All three children are') : 'The children are still waiting in your line. ') +
          'They do not ask for two seats. They ask for one, for either of them, so the children have someone.',
        flags: ['Returned', 'Freeze refugees'],
        clean: 'Civil records confirm they are the children\'s parents.',
        options: [
          { id: 'a', label: `Approve ${a.given}`, take: [0], note: 'One seat.' },
          { id: 'b', label: `Approve ${b.given}`, take: [1], note: 'One seat.' },
          { id: 'all', label: 'Approve both', take: [0, 1], note: 'Two seats.' },
          { id: 'deny', label: 'Deny both', take: [], note: 'Final, again.' },
        ] };
    },
  },
  {
    id: 'mother', weight: 6, max: 2,
    when: d => d.dossiers.some(x => x.status === 'denied' && x.people.length && x.list !== 'Intelligence' && !x.callback),
    make(d) {
      const prev = d.dossiers.find(x => x.status === 'denied' && x.people.length && x.list !== 'Intelligence' && !x.callback);
      prev.callback = true;
      const who = prev.people[0];
      const m = dkPerson(d, { age: Math.min(88, who.age + int(d, 22, 30)), family: who.family, sex: 'f' });
      return { list: 'Letter', people: [], noSeat: true, about: prev.id,
        text: `A letter from ${dkFull(m)}, sent through the site chaplain. "You turned away ${dkFull(who)} on ${'{deniedOn}'}. I do not ask you to change it. I only want to know whether anyone read the form, or whether it was a machine. Did a person decide?"`,
        flags: ['Letter', 'About your decision'],
        options: [
          { id: 'answer', label: 'Answer her yourself', take: [], fx: { exposure: 5 }, note: 'A signed letter leaves the site. Exposure rises a little.' },
          { id: 'file', label: 'File it unanswered', take: [], note: 'Nothing leaves the site.' },
        ] };
    },
  },
];

function dkYoungest(people, n) {
  return people.map((p, i) => [p.age, i]).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]).sort((a, b) => a - b);
}

// ------------------------------------------------------------------ routine cases
function dkRoutine(d) {
  const f = d.force || {};
  const role = f.role || dkPick(d, DK_ROUTINE_TRADES);
  const p = dkPerson(d, { age: int(d, 24, 62), role });
  const people = [p];
  const r = f.alone ? 0 : draw(d);
  if (r > 0.35) {
    const partner = dkPerson(d, { age: Math.max(20, p.age + int(d, -6, 6)), role: draw(d) < 0.5 ? dkPick(d, DK_ROUTINE_TRADES) : null, family: p.family });
    people.push(partner);
    const kids = r > 0.75 ? 2 : r > 0.55 ? 1 : 0;
    for (let i = 0; i < kids; i++) people.push(dkKid(d, p.family));
  }
  const list = DK_TRADE_TAGS[role] ? (draw(d) < 0.7 ? 'A' : 'C') : (draw(d) < 0.5 ? 'B' : 'C');
  const lie = DK_TRADE_TAGS[role] && dkRoll(d, d.lieChance);
  const others = people.slice(1).map(x => x.age < 16 ? `${x.given} (${x.age})` : `${x.given}, ${x.role === 'no listed trade' ? 'no listed trade' : x.role}`);
  const listWords = { A: 'List A (essential skills)', B: 'List B (households)', C: 'List C (ballot)' }[list];
  return {
    arc: 'routine', list, people,
    text: `${dkFull(p)}, ${p.age}, ${role}, from ${dkPick(d, PEOPLE_HOMES)}. ${listWords}.` +
      (others.length ? ` Household: ${others.join('; ')}.` : ' Travels alone.') + ' ' + dkPick(d, DK_ROUTINE_NOTES),
    flags: people.length > 1 ? ['Household of ' + people.length] : [],
    hidden: lie ? { kind: 'fraud', find: `The ${role} register has no ${dkFull(p)}. The qualification on the form was bought.` } : null,
    clean: 'Registers and identity papers agree with the form.',
  };
}

// ------------------------------------------------------------------ public
// Counts in option notes, written as words to match the authored cases.
const DK_COUNT = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
export function dossierOptions(dos) {
  if (dos.options) return dos.options;
  const ps = dos.people, out = [];
  if (ps.length === 1) out.push({ id: 'approve', label: 'Approve', take: [0], note: 'One seat.' });
  else {
    out.push({ id: 'all', label: ps.length === 2 ? 'Approve both' : `Approve all ${ps.length}`, take: ps.map((p, i) => i), note: `${DK_COUNT[ps.length] || ps.length} seats.` });
    const kids = ps.map((p, i) => [p, i]).filter(([p]) => p.age < 16).map(([, i]) => i);
    out.push({ id: 'one', label: `Approve ${ps[0].given} alone`, take: [0], refuse: kids.length ? 0.35 : 0.15, note: `One seat. ${ps.length === 2 ? ps[1].given + ' stays' : 'The others stay'}, and ${ps[0].given} may refuse to board alone.` });
    if (kids.length && kids.length < ps.length) out.push({ id: 'kids', label: kids.length === 1 ? 'Approve the child only' : `Approve the ${kids.length} children`, take: kids, note: `${DK_COUNT[kids.length] || kids.length} seat${kids.length > 1 ? 's' : ''}. The adults stay.` });
  }
  out.push({ id: 'deny', label: ps.length === 2 ? 'Deny both' : ps.length > 1 ? 'Deny all' : 'Deny', take: [], note: ps.length === 2 ? 'Neither goes.' : ps.length > 1 ? 'They all stay.' : (ps[0].sex === 'f' ? 'She stays.' : 'He stays.') });
  return out;
}

export function makeDossier(d, n, force) {
  if (force) {
    d.force = force;
    try {
      const pick = DK_ARCS.find(a => a.id === force.arc);
      const body = pick ? pick.make(d) : dkRoutine(d);
      if (pick) d.arcsUsed[pick.id] = (d.arcsUsed[pick.id] || 0) + 1;
      return dkFinish(d, n, body, pick ? pick.id : 'routine');
    } finally { d.force = null; }
  }
  const ready = DK_ARCS.filter(a => !a.followup && (d.arcsUsed[a.id] || 0) < a.max && (!a.when || a.when(d)) && a.id !== d.lastArc);
  const authoredShare = 0.45;
  let body, arc = 'routine';
  if (ready.length && draw(d) < authoredShare) {
    const total = ready.reduce((s, a) => s + a.weight, 0);
    let x = draw(d) * total, pick = ready[0];
    for (const a of ready) { x -= a.weight; if (x < 0) { pick = a; break; } }
    body = pick.make(d); arc = pick.id;
    d.arcsUsed[arc] = (d.arcsUsed[arc] || 0) + 1;
  } else body = dkRoutine(d);
  d.lastArc = arc;
  return dkFinish(d, n, body, arc);
}

function dkFinish(d, n, body, arc) {
  if (body.people.length) body.people[0].principal = true;
  const dos = {
    id: 'D' + String(n).padStart(3, '0'), ref: `EX-NP-97-${String(1000 + int(d, 0, 8999))}`,
    arc, list: body.list, people: body.people, text: body.text, flags: body.flags || [],
    hidden: body.hidden || null, clean: body.clean || 'Registers and identity papers agree with the form.',
    noSeat: !!body.noSeat, about: body.about || null, meta: body.meta || null, options: body.options || null,
    checked: false, checkText: null, status: 'pending', choice: null, arrive: d.t, expires: null,
  };
  dos.options = dossierOptions(dos);
  return dos;
}

export function checkDossier(d, dos) {
  if (dos.checked) return dos.checkText;
  dos.checked = true;
  if (dos.hidden) {
    dos.checkText = dos.hidden.find;
    if (dos.hidden.kind === 'fraud') dos.people[0].tags = [];
    if (dos.hidden.kind === 'contagion') dos.flags.push('Quarantine berth');
    if (dos.hidden.kind === 'violent') dos.flags.push('Violent record');
    if (dos.hidden.kind === 'note') dos.flags.push('Undisclosed illness');
    if (dos.hidden.kind === 'filed') dos.flags.push('Story already filed');
  } else dos.checkText = dos.clean;
  return dos.checkText;
}
