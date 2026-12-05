# World and lore data: The Noah Protocol

The world layer for the private demo, set in the Ex Uno universe (ex-uno.com, (c) Jon Hill, all rights reserved).
Code: `exuno/world/` (`timeline.js`, `organisations.js`, `glossary.js`, `places.js`, `records.js`).
Tests: `tests/unit/world_*.test.js` (run `node --test 'tests/unit/*.test.js'`).

Rules this data follows:
- Names, dates and short labels from ex-uno.com are used as facts and marked `status: 'canon'` with the page they came from.
- All prose (summaries, definitions, roles, archive records) is our own wording. No passages, images or logos were copied.
- Anything invented is `status: 'default'`. Anything from an earlier study that the site no longer shows is `status: 'unconfirmed'` with a note.
- Insignia are empty slots (`asset: 'official-wanted'`) waiting for official art from Jon Hill.

Facts were re-checked against the site on 2026-12-05.

## Canon (from ex-uno.com)

| Fact | Where in the data | Source page |
|---|---|---|
| Age of Cataclysms, 2089 to 2097, in System 1; ordered events: Blast Wave, Interloper's Intervention, Advent of Utu, First Death Valley, Great Freeze, Second Death Valley, The Parting, Journey of Tundra, First Great Cataclysm, Avalon Arrival | timeline `age-of-cataclysms`, glossary | /eu-lore-glossary---the-age-of-cataclysms |
| Second Great Cataclysm (2GC), 10 August 2097, ends Earth | timeline, `WORLD_END_DATE`, glossary | /eu-lore-glossary---2gc |
| Apex War begins 2095; ends with the 2GC in 2097, or with Schrodinger's Gambit in 2099 on another view | timeline `apex-war` | /eu-lore-glossary--wars-of-the-first-space-age |
| The Draft: the largest unified mobilisation, part of the Apex War | glossary | /eu-lore-glossary---the-draft--apex-war |
| Noah Protocol: UNJSC selection and transport programme; candidate lists, transport logistics, drop-ship schedules, keeping non-candidates unaware; lists drawn before the Advent of Utu, amended before the 2GC; rescued join the Human Remnant fleet | glossary, org `unjsc` | /eu-lore-glossary---the-noah-protocol |
| United Nations Joint Space Command (UNJSC) | org `unjsc` | /eu-lore-glossary---the-noah-protocol |
| Official Remnant Commission (ORC) | org `orc` | /universe |
| Interloper: uninhabited rogue planet, unknown origin, a main cause of the cataclysms; no mass, size, speed or path given | glossary | /eu-lore-glossary---interloper |
| Utu: a new star born in the 21st century, named for the Sumerian sun god; no physics given | glossary | /eu-lore-glossary---utu |
| Human Remnant: fewer than 700 million who left before the 2GC | glossary | /eu-lore-glossary---the-human-remnant |
| Space navies from 2026; British Royal Space Navy | timeline, org `royal-space-navy`, glossary | /eu-lore-glossary---space-navies |
| FAL Group (Followers And Leaders Group): GEM (Gravito Electro Magnetism) technology, surface-to-space transit | org, glossary `fal-group`, `gem` | /eu-lore-glossary---fal-group |
| 2023: Outer Space Treaty abolished, GEM emerges, colonisation of System 1 begins | timeline, glossary | /eu-lore-glossary---colonisation |
| Inter-Stellar Treaty Organisation (ISTO); Eurasian Security Alliance (ESA); Mars settlement in the Second Cold War | orgs `isto`, `esa-bloc` | /eu-lore-glossary--wars-of-the-first-space-age |

## Unconfirmed (from the earlier study; not found when re-checked)

| Item | Status note |
|---|---|
| Phobos Incident, 2089 | Not named on any page re-checked. |
| Interloper's Intervention, 2090 | Event and order canon; year not stated on the site. |
| Advent of Utu, 2090 | Event and order canon; year not stated on the site. |
| Great Freeze, 2092 | Event and order canon; year not stated on the site. |
| Prima Colonia (Mars) | The Colonisation page names no colonies. |
| "GEM drive" | Site says "GEM technology" / "GEM Tech". Glossary uses the site's wording. |

## Defaults invented for the demo

| Item | Where | Notes |
|---|---|---|
| Noah Protocol lists drawn up in 2089 | timeline `noah-protocol-lists` | Site says only "before the Advent of Utu". |
| Abbreviation RSN for the Royal Space Navy | org `royal-space-navy` | |
| "Lift site" as a term | glossary `lift-site` | |
| 9 lift sites (Kourou, Alcantara, Malindi, Sriharikota, Wenchang, Biak, Kiritimati, Cape Canaveral, Libreville) | `LIFT_SITES` | Real low-latitude coastal places. Site names no launch sites. |
| 3 fleet parking orbits (Holding Low, Marshalling Ring, Escort Track) | `FLEET_ORBITS` | Site gives no orbits. |
| 11 archive records, EX-NP-2089-0112 to EX-NP-2097-0809 | `ARCHIVE_RECORDS` | Original prose. `basis` lists the canon facts each leans on. Ref format `EX-NP-YYYY-NNNN` is ours. |
| ORC as keeper of the recovered archive | framing in `records.js` | Fits the ORC name; the site doesn't describe the ORC's role. |
| Interloper and Utu physics | none | Deliberately left out. Tracking notes stay qualitative. |

## Open questions for Jon Hill

1. Phobos Incident: is it canon, and is 2089 its year?
2. Years for Interloper's Intervention, Advent of Utu and the Great Freeze: are 2090, 2090 and 2092 right? The site gives the order only.
3. Is the JSC mark on the site UNJSC's? Could you supply official insignia for UNJSC, ORC, the Royal Space Navy, FAL Group, ISTO and ESA?
4. Prima Colonia: is it canon as Mars's first colony, and under that name?
5. Is there a canon drop-ship or surface-to-space craft (FAL?), and are there canon launch sites or a canon number of seats?
6. When was the Noah Protocol activated, and who signed the order?
7. What is the ORC's role, and when was it founded (before or after the 2GC)? Is it right to frame the archive as an ORC holding?
8. Does the Noah Protocol move people to the Human Remnant fleet directly, or through colonies first?
9. Is there a canon reference format for archive documents and citizen dossiers? The Kickstarter sample dossier is an image only. The Noah Protocol page shows codes like "EX-NH...".
10. For the game, should the Apex War end in 2097 (the 2GC) or 2099 (Schrodinger's Gambit)?
11. Where should the Blast Wave, the Death Valleys, The Parting, Journey of Tundra, the First Great Cataclysm and the Avalon Arrival fall in 2089 to 2097?
