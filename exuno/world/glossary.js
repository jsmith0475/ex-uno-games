// Glossary for The Noah Protocol demo (Ex Uno universe, (c) Jon Hill / ex-uno.com).
// Terms are canon names from ex-uno.com; every definition is a short line in our own words.

const GLOSSARY_SITE = 'https://www.ex-uno.com';

export const GLOSSARY = [
  {
    id: 'noah-protocol', term: 'The Noah Protocol',
    definition: 'UNJSC\'s secret programme to choose who escapes the 2GC and get them off-world: lists, lift schedules, silence.',
    status: 'canon', source: GLOSSARY_SITE + '/eu-lore-glossary---the-noah-protocol',
  },
  {
    id: 'interloper', term: 'Interloper',
    definition: 'An empty rogue planet of unknown origin, found to be a main driver of the cataclysm years.',
    status: 'canon', source: GLOSSARY_SITE + '/eu-lore-glossary---interloper',
    note: 'Site gives no mass, size, speed or path. Anything numeric in the game is a default.',
  },
  {
    id: 'utu', term: 'Utu',
    definition: 'A new star born in the twenty-first century, named for the Sumerian sun god.',
    status: 'canon', source: GLOSSARY_SITE + '/eu-lore-glossary---utu',
    note: 'Site gives no physical description.',
  },
  {
    id: 'age-of-cataclysms', term: 'The Age of Cataclysms',
    definition: 'The run of disasters in System 1 from 2089 to 2097, from the Blast Wave to the Avalon Arrival.',
    status: 'canon', source: GLOSSARY_SITE + '/eu-lore-glossary---the-age-of-cataclysms',
  },
  {
    id: 'second-great-cataclysm', term: 'The Second Great Cataclysm (2GC)',
    definition: 'The last blow, on 10 August 2097, that ended nine years of disaster and ended Earth.',
    status: 'canon', source: GLOSSARY_SITE + '/eu-lore-glossary---2gc',
  },
  {
    id: 'human-remnant', term: 'The Human Remnant',
    definition: 'The name the survivors gave themselves: fewer than 700 million people who left before the 2GC.',
    status: 'canon', source: GLOSSARY_SITE + '/eu-lore-glossary---the-human-remnant',
  },
  {
    id: 'space-navies', term: 'Space Navies',
    definition: 'The general name for national military forces in space, built from 2026 onward.',
    status: 'canon', source: GLOSSARY_SITE + '/eu-lore-glossary---space-navies',
  },
  {
    id: 'fal-group', term: 'FAL Group',
    definition: 'The company that came to supply most of humanity\'s space hardware, from propulsion to surface-to-space transit.',
    status: 'canon', source: GLOSSARY_SITE + '/eu-lore-glossary---fal-group',
  },
  {
    id: 'gem', term: 'GEM (Gravito Electro Magnetism)',
    definition: 'FAL\'s core technology, demonstrated in 2023, behind its propulsion and lift systems.',
    status: 'canon', source: GLOSSARY_SITE + '/eu-lore-glossary---fal-group',
    note: 'The site says "GEM technology" / "GEM Tech"; the phrase "GEM drive" was not found and is ours.',
  },
  {
    id: 'colonisation', term: 'Colonisation',
    definition: 'Settlement of worlds, moons and asteroids in System 1 from 2023, and later brief efforts in other systems.',
    status: 'canon', source: GLOSSARY_SITE + '/eu-lore-glossary---colonisation',
  },
  {
    id: 'wars-first-space-age', term: 'Wars of the First Space Age',
    definition: 'The conflicts from the Second Cold War to the Apex War and beyond, as humanity took its quarrels upward.',
    status: 'canon', source: GLOSSARY_SITE + '/eu-lore-glossary--wars-of-the-first-space-age',
  },
  {
    id: 'the-draft', term: 'The Draft (Apex War)',
    definition: 'National call-ups that together made the largest single mobilisation humanity ever saw.',
    status: 'canon', source: GLOSSARY_SITE + '/eu-lore-glossary---the-draft--apex-war',
  },
  {
    id: 'system-1', term: 'System 1',
    definition: 'Earth\'s home star system, as later numbering has it.',
    status: 'canon', source: GLOSSARY_SITE + '/eu-lore-glossary---the-age-of-cataclysms',
  },
  {
    id: 'lift-site', term: 'Lift site',
    definition: 'A ground station where Noah Protocol candidates board for orbit.',
    status: 'default', source: null,
    note: 'The site mentions drop-ship schedules but no launch sites, craft or numbers.',
  },
];
