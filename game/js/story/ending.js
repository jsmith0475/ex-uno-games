// How the story ends: read back from everything the captain did. No drawing here.
const fmt = n => n.toLocaleString('en-US');

/** @param {object} c the campaign record. Returns { title, lead, paras: string[], tally: [label, value][] } */
export function ending(c) {
  const f = c.flags || {};
  // how far the captain opened the door to people who were on no list
  const opened = [f.haleDeal === 'hull' || f.haleDeal === 'carry', f.lastSite === 'camp', f.stowaways === true, f.requisition === 'yard' || f.requisition === 'free',
    f.cruiserAlly === true, f.riggersListed === true, f.gaveBarge === true, f.raidersAboard === true, f.overloaded === true, f.tender === 'saved'].filter(Boolean).length;
  const title = opened >= 6 ? 'The captain who opened the list' : opened <= 2 ? 'The captain who kept the list' : 'The captain who bent the list';
  const lead = opened >= 6 ? 'You were given a list of who could be saved, and for eight years you treated it as a place to start.'
    : opened <= 2 ? 'You were given a list of who could be saved, and you kept faith with it when it would have been easier not to.'
      : 'You were given a list of who could be saved. Sometimes you held to it and sometimes you could not, and you never found the rule for which.';
  const P = [];
  P.push(`RSN Windward left with the fleet on 10 August 2097, the day the Second Great Cataclysm took the Earth. Over eight years her captain brought ${fmt(c.saved)} people aboard, and lost ${fmt(c.lost)}.`);
  P.push('Across System 1 fewer than seven hundred million people got away, in fleets beyond counting. In the years that followed they gave themselves a name: the Human Remnant.');
  if (f.haleDeal === 'hull') P.push('A thirteenth ark that appears on no UNJSC document sailed at the back of the line. The riggers named her Kestrel. Tomas Hale, harbour pilot, brought her out of the yard himself with three thousand one hundred people aboard.');
  else if (f.haleDeal === 'carry') P.push('The Windward\'s hold carried Tomas Hale\'s people out, standing in shifts. Hale was not with them. He turned the Long Winter back toward the ice for the ones who would not come.');
  else if (f.haleDeal === 'none') P.push('Tomas Hale watched the fleet go from the Long Winter with three thousand one hundred people who had nowhere to be. He did not fire. He said only that someone should be there to see it.');
  if (f.saved_riggers === false) P.push('Joss Varga built thirteen keels for a captain he never forgave for Kestrel Ring, and never once built one badly.');
  else if (f.riggersListed) P.push('Joss Varga sailed in Ark One with the riggers who built her, on a manifest signed in your hand.');
  else if (f.riggersListed === false) P.push('Joss Varga built the arks and was on none of them. He stayed with the yard. The cradle lights were still on when the fleet lost sight of it.');
  if (f.yardPace === 'fast') P.push('The yard ran double shifts on your word and finished more hulls than anyone thought it could. There is a wall of names in the yard chapel. You know how many.');
  if (f.cruiserAlly === true) P.push('The cruiser Halcyon was the last ship out, astern of the Windward, flying Royal Space Navy colours though no order had reached her in a year. Eleven hundred people from Norfolk were aboard the arks because of her guns.');
  else if (f.cruiserAlly === false) P.push('The cruiser Halcyon did not sail. Captain Sorensen kept her in her parking orbit with three hundred crew and thirty years of reactor, over a white Earth.');
  if (f.lastSite === 'camp') P.push('At Canaveral you lifted the camp and left the list on the pad. The UNJSC relieved you of command, effective the day after departure, and then discovered there was no longer anywhere to send the letter.');
  else if (f.lastSite === 'listed') P.push('At Canaveral you lifted the list and left the camp on the shelf. The arks have the engineers they were planned round. You have not been back to that part of the log.');
  if (f.requisition === 'seize') P.push('Ark Twelve flies on a drive that a schoolteacher called Inês Duarte and six hundred neighbours built a ship round. They were held for the list. The list did not reach them.');
  else if (f.requisition === 'yard') P.push('Ark Twelve flies on Marguerite\'s drive, and Marguerite\'s six hundred sailed in her as crew: a harbour town that built its own way off the Earth and then built yours.');
  else if (f.requisition === 'free') P.push('Ark Twelve never flew. Forty thousand berths stayed in the cradle for want of a drive that you logged as not worth the trip. Marguerite reached the ice camps.');
  if (f.stowaways === true) P.push('Somewhere in the fleet there are forty people from Cape Fear who are on no manifest. A loadmaster\'s scale was reading high that week.');
  if (f.familiesTogether === true) P.push('Deck nine of Ark One is still berthed by family, against the list. It is said to be the loudest deck in the fleet.');
  if (f.brotherSaved === true) P.push('Mateo Reyes flies a tender for Ark Two. His brother has stopped watching his hull readout. Mostly.');
  else if (f.brotherSaved === false) P.push('Lieutenant Reyes keeps a second name on his locker. He served out the voyage at his board and was never late to it.');
  if (f.openData === true) P.push('Because you told the world in 2089, eleven thousand people with telescopes watched the sky for the fleet until their power failed. Dr. Rao kept the list of their towns.');
  else if (f.openData === false) P.push('The world learned about the Interloper from the tides, not from you. Dr. Rao never raised it again. He never quite stopped raising it, either.');
  if (f.tender === 'saved') P.push('The pad crews of Kourou and Canaveral, who launched everyone else and turned off the lights, came aboard twenty minutes after the fleet had gone. The Windward caught it up.');
  else if (f.tender === 'left' || f.tender === 'lost') P.push('The pad crews of Kourou and Canaveral launched everyone else and did not come themselves. Commander Okafor stayed on their channel until it went quiet.');
  if (f.firedOnFleeing) P.push('There is one line in the log you would take back: a ship that was already running.');
  P.push(opened >= 6 ? 'Nobody ever told you that you had the authority to do what you did. Nobody who was aboard at the end asked.' : opened <= 2 ? 'The fleet that left was the fleet that was planned: the right hands on every deck. Whether that was the same thing as the right people, you have the whole voyage to consider.' : 'Okafor closed the log for you that night. She wrote one line under the last entry: "Did what could be done."');
  return { title, lead, paras: P, tally: [['Brought aboard', fmt(c.saved)], ['Lost', fmt(c.lost)], ['Missions', String(c.log.length)]] };
}
