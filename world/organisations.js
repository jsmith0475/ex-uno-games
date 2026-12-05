// Organisations of the Ex Uno universe used by The Noah Protocol demo ((c) Jon Hill / ex-uno.com).
// Names are facts from ex-uno.com; every role line is our own wording.
// Insignia are empty slots only: official artwork is to be supplied by Jon Hill. Never draw, trace or
// describe a logo for reproduction here.

const ORG_SITE = 'https://www.ex-uno.com';

function orgSlot(note) {
  return { asset: 'official-wanted', note };
}

export const ORG_LIST = [
  {
    id: 'unjsc', name: 'United Nations Joint Space Command', short: 'UNJSC',
    role: 'Runs the Noah Protocol: decides who goes, schedules the lift and keeps the secret.',
    status: 'canon', source: ORG_SITE + '/eu-lore-glossary---the-noah-protocol',
    insignia: orgSlot('Official UNJSC mark wanted from Jon Hill. The site shows a "JSC" mark; do not redraw it.'),
  },
  {
    id: 'orc', name: 'Official Remnant Commission', short: 'ORC',
    role: 'Keeper of the record after Earth. In this demo, the archive the player reads is an ORC holding.',
    status: 'canon', source: ORG_SITE + '/universe',
    insignia: orgSlot('Official ORC mark wanted from Jon Hill.'),
  },
  {
    id: 'royal-space-navy', name: 'British Royal Space Navy', short: 'RSN',
    role: 'A national space navy; in this demo it escorts the lift and watches the orbital holding areas.',
    status: 'canon', source: ORG_SITE + '/eu-lore-glossary---space-navies',
    note: 'Name is canon; the abbreviation RSN is our default.',
    insignia: orgSlot('Official Royal Space Navy mark wanted from Jon Hill.'),
  },
  {
    id: 'fal-group', name: 'FAL Group (The Followers And Leaders Group)', short: 'FAL',
    role: 'The dominant supplier of space hardware, including GEM technology and surface-to-space transit.',
    status: 'canon', source: ORG_SITE + '/eu-lore-glossary---fal-group',
    insignia: orgSlot('Official FAL Group mark wanted from Jon Hill.'),
  },
  {
    id: 'isto', name: 'Inter-Stellar Treaty Organisation', short: 'ISTO',
    role: 'One of the great blocs of the Second Cold War.',
    status: 'canon', source: ORG_SITE + '/eu-lore-glossary--wars-of-the-first-space-age',
    insignia: orgSlot('Official ISTO mark wanted from Jon Hill.'),
  },
  {
    id: 'esa-bloc', name: 'Eurasian Security Alliance', short: 'ESA',
    role: 'A rival bloc of the Second Cold War, Russian-led.',
    status: 'canon', source: ORG_SITE + '/eu-lore-glossary--wars-of-the-first-space-age',
    insignia: orgSlot('Official Eurasian Security Alliance mark wanted from Jon Hill.'),
  },
  {
    id: 'prima-colonia', name: 'Prima Colonia', short: 'Prima Colonia',
    role: 'The first settlement on Mars, a destination and a voice on the transmission bands.',
    status: 'unconfirmed', source: null,
    note: 'From an earlier study. The Colonisation glossary page names no colonies; Mars settlement itself is canon (Wars of the First Space Age page).',
    insignia: orgSlot('Official Prima Colonia mark wanted from Jon Hill, if one exists.'),
  },
];
