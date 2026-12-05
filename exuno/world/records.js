// Archive records for The Noah Protocol demo, in the shape the kit's filePanel() takes:
// { ref, title, source, release: 'open'|'staff'|'restricted', date, pages: [string] }.
// Every record is INVENTED for this demo (status 'default'); all prose is original. The field `basis`
// lists the canon facts each record leans on, as ids into WORLD_TIMELINE ('timeline:'), ORG_LIST ('org:')
// and GLOSSARY ('glossary:'). No physical figures for the Interloper or Utu are given anywhere here:
// ex-uno.com states none, and tracking notes stay qualitative.
// Framing: files recovered from the pre-2GC record and held by the Official Remnant Commission.

const RECORDS_UNJSC = 'United Nations Joint Space Command';
const RECORDS_RSN = 'British Royal Space Navy';
const RECORDS_FAL = 'FAL Group';

export const ARCHIVE_RECORDS = [
  {
    ref: 'EX-NP-2089-0112',
    title: 'Standing Order One: Protocol Activation',
    source: RECORDS_UNJSC, orgId: 'unjsc', release: 'restricted', date: '2089-11-03',
    status: 'default',
    basis: ['glossary:noah-protocol', 'org:unjsc', 'timeline:age-of-cataclysms', 'timeline:noah-protocol-lists'],
    pages: [
      `By authority of the Joint Command, the contingency known as the Noah Protocol is moved from planning to execution. This order is effective on receipt and is not to be discussed outside cleared rooms.\n\nThe Command has concluded that the present run of events is not a passing emergency. Planning will proceed on the assumption that some part of the population must be moved off-world, and that it will not be possible to move everyone.`,
      `Directorates will begin compiling candidate lists under the criteria in Annex B. Lists are drawn by function, not by rank or wealth; any officer found to have placed a name for private reasons will be relieved.\n\nTransport, scheduling and security cells stand up today. Their work is to remain separate, so that no single office holds the whole picture. Questions go up the chain, never sideways.\n\nWe are asked to decide who continues. Do it carefully. Do it quietly. Keep a record, because someone will one day ask how it was done.`,
    ],
  },
  {
    ref: 'EX-NP-2090-0147',
    title: 'Interloper Tracking Note 7 (Qualitative)',
    source: RECORDS_UNJSC, orgId: 'unjsc', release: 'staff', date: '2090-04-18',
    status: 'default',
    basis: ['glossary:interloper', 'timeline:interloper-intervention', 'glossary:system-1'],
    pages: [
      `Observation cells continue to follow the body now called the Interloper. It is a planet, it is dark, and it belongs to no star we know. Its point of origin remains unknown.\n\nThe working view of the cell is that its passage, not chance, accounts for much of what the home system has suffered since last year. We are no longer confident that any part of System 1 is undisturbed by it.\n\nThis note deliberately carries no figures. Estimates move week to week, and every leaked number so far has caused more harm than the truth it was meant to describe. Planning staff should treat the Interloper as a cause that will not be removed, and plan the lift around its effects rather than around a forecast.`,
    ],
  },
  {
    ref: 'EX-NP-2090-0311',
    title: 'Candidate Lists: Secrecy and Handling',
    source: RECORDS_UNJSC, orgId: 'unjsc', release: 'restricted', date: '2090-10-22',
    status: 'default',
    basis: ['glossary:noah-protocol', 'org:unjsc', 'timeline:advent-of-utu', 'timeline:noah-protocol-lists'],
    pages: [
      `With the arrival of the new light in the sky, public fear has a face, and the candidate lists become the most dangerous documents this Command holds.\n\nThe following apply at once. No candidate is to be told of selection before their transport window is assigned. No non-candidate is to be told that a list exists. Staff who appear on a list will not handle any list, including their own.\n\nLists are stored in parts. A name, a function and a lift assignment are never kept in the same place.`,
      `We recognise what this asks of staff. Each of you knows people who are not on any list. You may not warn them. You may not trade, hint or promise.\n\nThe Command does not pretend this is fair. It is the least unfair method we could find, and it fails completely the moment it becomes a rumour. Breaches will be treated as offences against the Protocol itself.`,
    ],
  },
  {
    ref: 'EX-NP-2091-0058',
    title: 'Lift Site Readiness Survey, First Cycle',
    source: RECORDS_UNJSC, orgId: 'unjsc', release: 'staff', date: '2091-05-02',
    status: 'default',
    basis: ['glossary:noah-protocol', 'org:unjsc', 'glossary:fal-group'],
    pages: [
      `Survey teams have now visited every proposed lift site. Each was graded on four things: how quickly craft can be turned around, how many people can be held safely before boarding, how well the ground has stood up to the last two years, and how easily the site can be closed to the public.\n\nCoastal equatorial sites remain the strongest. Several inland sites have been dropped after ground movement and water loss.`,
      `Site 01 is ready for trial movements. Sites 03 and 06 need new accommodation blocks before they can hold candidates overnight. Site 08 is well equipped but sits further from the equator than we would like and will carry a lower share of the schedule.\n\nAll sites report the same weakness: people. We can build pads faster than we can train staff we are allowed to trust.`,
    ],
  },
  {
    ref: 'EX-NP-2091-0233',
    title: 'Statement of Surface-to-Space Capacity',
    source: RECORDS_FAL, orgId: 'fal-group', release: 'restricted', date: '2091-08-30',
    status: 'default',
    basis: ['org:fal-group', 'glossary:fal-group', 'glossary:gem'],
    pages: [
      `Prepared for the Joint Command at its request. FAL Group confirms that its surface-to-space fleet, built on GEM technology, will be placed at the disposal of the Protocol schedule on the terms already agreed.\n\nThe Group wishes to be plain about its limits. Production can be raised, but not tenfold, and not quickly. Every airframe diverted from orbital supply is one that is not maintaining the settlements that candidates will be sent toward.`,
      `The Group recommends that the Command plan on steady rotation rather than surge. Craft that fly a sustainable cycle will still be flying in the final months. Craft that are pushed now will not.\n\nThis statement is supplied in confidence. It is not to be read as an offer to any other party, and the Group asks that its contents not appear in any public account of the lift.`,
    ],
  },
  {
    ref: 'EX-NP-2092-0420',
    title: 'Great Freeze: Heat, Fuel and Water at the Lift Sites',
    source: RECORDS_UNJSC, orgId: 'unjsc', release: 'staff', date: '2092-12-09',
    status: 'default',
    basis: ['timeline:great-freeze', 'org:unjsc', 'glossary:age-of-cataclysms'],
    pages: [
      `The cold has reached sites that were chosen precisely because they were never cold. Pipework designed for heat is splitting. Propellant handling has slowed to a third of its planned rate while crews learn equipment they were never trained on.\n\nWater is the first priority. Holding areas cannot take candidates if they cannot keep them warm and supplied for the days before boarding.`,
      `Fuel allocation is revised as follows: heating for holding blocks comes first, then pad operations, then everything else. Local authorities near each site will ask why the lift sites are warm while their towns are not. Staff are to answer that the sites are military installations and nothing more.\n\nThat answer will not hold forever. Site commanders should plan for the day it stops working.`,
    ],
  },
  {
    ref: 'EX-NP-2093-0019',
    title: 'Escort Allocation for the Holding Orbits',
    source: RECORDS_RSN, orgId: 'royal-space-navy', release: 'staff', date: '2093-02-14',
    status: 'default',
    basis: ['org:royal-space-navy', 'glossary:space-navies', 'glossary:noah-protocol'],
    pages: [
      `In support of the Joint Command, the Royal Space Navy will maintain a standing patrol over the holding and marshalling orbits used by the lift.\n\nEscort captains are reminded that their task is protection, not inspection. Craft in the holding orbits carry civilians who do not yet know where they are going. They are to be treated as passengers under naval care, whatever flag their transport carries.\n\nAny vessel approaching the holding orbits without a schedule code is to be warned off twice on open channels before any further action is considered. Every warning is to be logged in full. When this period is examined, the Navy intends to be able to show exactly what it did and why.`,
    ],
  },
  {
    ref: 'EX-NP-2095-0602',
    title: 'The Draft and the Lift: Staffing Under Pressure',
    source: RECORDS_UNJSC, orgId: 'unjsc', release: 'restricted', date: '2095-09-27',
    status: 'default',
    basis: ['timeline:apex-war', 'glossary:the-draft', 'org:unjsc'],
    pages: [
      `National call-ups for the war are reaching into lift site staff. In the past month, four sites have lost trained pad crews to the Draft, and two have lost security staff with full Protocol clearance.\n\nThe Command has asked member governments to exempt Protocol personnel. Most have refused, or agreed in principle and done nothing. We cannot explain why these people matter without explaining what they are for.`,
      `Site commanders will now cross-train every remaining member of staff in at least two roles. Lift windows will be consolidated across fewer sites where needed. No site is to be closed without the Command's approval.\n\nThe war is real, and so is the deadline behind it. We will not win one by losing the other. Report every loss of cleared staff within a day. Keep the schedule moving.`,
    ],
  },
  {
    ref: 'EX-NP-2096-0871',
    title: 'Intercept: Open-Band Transmission near Site 04',
    source: RECORDS_RSN, orgId: 'royal-space-navy', release: 'restricted', date: '2096-06-11',
    status: 'default',
    basis: ['org:royal-space-navy', 'timeline:apex-war', 'glossary:noah-protocol'],
    pages: [
      `Intercepted on an open civilian band, low power, origin estimated within forty kilometres of Lift Site 04. Recorded and transcribed by a naval listening post. Speaker unknown.\n\n"If anyone at the coast is hearing this. We see the lights going up every night now. We have stopped believing they are weather satellites. We are not asking for seats. We are asking whether there is a list, and whether anyone is going to tell us when it closes."`,
      `Analyst note: the speaker does not name the Protocol and shows no knowledge of how it works. The message has been repeated on the same band for six nights.\n\nRecommendation: no response, no jamming. Jamming would confirm that the message matters. The intercept is passed to the Joint Command for its awareness. The listening post asks to be told whether anyone ever answered.`,
    ],
  },
  {
    ref: 'EX-NP-2097-0502',
    title: 'Final Amendments to the Candidate Lists',
    source: RECORDS_UNJSC, orgId: 'unjsc', release: 'restricted', date: '2097-05-19',
    status: 'default',
    basis: ['glossary:noah-protocol', 'timeline:second-great-cataclysm', 'org:unjsc'],
    pages: [
      `On the Command's latest assessment, the remaining time is now measured in months. The candidate lists are reopened for a final round of amendment, after which they close permanently.\n\nAmendments may only replace a candidate who can no longer travel, or reassign a candidate to a site that is still operating. No new categories will be added. No list will grow.`,
      `Directorates will hear appeals from staff about names that were left off. They will hear all of them, and grant almost none. Record each appeal and its answer in full. These records are not to be destroyed.\n\nWe were told at the start that one day someone would ask how this was done. That day is close. Let the answer be complete.`,
    ],
  },
  {
    ref: 'EX-NP-2097-0809',
    title: 'Last Window: All Sites',
    source: RECORDS_UNJSC, orgId: 'unjsc', release: 'open', date: '2097-08-09',
    status: 'default',
    basis: ['timeline:second-great-cataclysm', 'glossary:human-remnant', 'org:unjsc', 'org:royal-space-navy'],
    pages: [
      `To all lift sites, all holding orbits, all escort vessels. This is the last scheduled window.\n\nEvery craft that can fly will fly. Release the holding blocks. Board every confirmed candidate on site. If seats remain after confirmed candidates are aboard, site commanders are authorised to fill them at their own discretion, and that authority is recorded here so that no one carries it alone.\n\nEscorts will hold until the final craft clears the marshalling ring, then join the fleet.\n\nTo the staff who built and ran these sites and are not travelling: the Command has no words that are equal to what you have done. Thank you. This channel stays open until it cannot.`,
    ],
  },
];
