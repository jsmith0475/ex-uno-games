// Places for The Noah Protocol demo. ALL of this is invented for the demo (status 'default').
// ex-uno.com names no launch sites, no drop-ship or transport designs and no parking orbits; the
// Noah Protocol page only says the protocol covered transport logistics and drop-ship schedules.
// Locations are real places near the equator or a coast, chosen because they suit eastward launches.
// Shapes follow the screen kit: site { id, name, lat, lon }, orbit { id, incDeg, raanDeg, altKm }.

export const PLACES_FICTION_NOTE =
  'Lift sites and fleet orbits are working defaults for this demo, not Ex Uno canon. ' +
  'The Ex Uno site gives no launch sites, craft or orbits; Jon Hill may replace any of them.';

const PLACES_SITE_NOTE = 'Invented site. ex-uno.com names no launch sites; real geography chosen for a low-latitude coastal launch.';

function placesSite(n, place, lat, lon, region) {
  const num = String(n).padStart(2, '0');
  return {
    id: 'lift-' + num, name: 'Lift Site ' + num + ' · ' + place,
    place, region, lat, lon, status: 'default', source: null, note: PLACES_SITE_NOTE,
  };
}

export const LIFT_SITES = [
  placesSite(1, 'Kourou', 5.24, -52.77, 'French Guiana'),
  placesSite(2, 'Alcântara', -2.37, -44.40, 'Brazil'),
  placesSite(3, 'Malindi', -2.94, 40.21, 'Kenya'),
  placesSite(4, 'Sriharikota', 13.72, 80.23, 'India'),
  placesSite(5, 'Wenchang', 19.61, 110.95, 'China'),
  placesSite(6, 'Biak', -1.18, 136.05, 'Indonesia'),
  placesSite(7, 'Kiritimati', 1.87, -157.40, 'Kiribati'),
  placesSite(8, 'Cape Canaveral', 28.49, -80.58, 'United States'),
  placesSite(9, 'Libreville', 0.39, 9.45, 'Gabon'),
];

export const FLEET_ORBITS = [
  {
    id: 'orbit-holding-low', name: 'Holding Low', incDeg: 6.0, raanDeg: 40, altKm: 420,
    role: 'First parking orbit for craft arriving from the equatorial lift sites.',
    status: 'default', source: null, note: 'Invented. The site gives no orbits.',
  },
  {
    id: 'orbit-marshal', name: 'Marshalling Ring', incDeg: 28.5, raanDeg: 160, altKm: 780,
    role: 'Where loaded craft gather and are handed to the fleet.',
    status: 'default', source: null, note: 'Invented. The site gives no orbits.',
  },
  {
    id: 'orbit-escort', name: 'Escort Track', incDeg: 51.6, raanDeg: 285, altKm: 1100,
    role: 'Patrol orbit for navy escorts watching the holding areas.',
    status: 'default', source: null, note: 'Invented. The site gives no orbits.',
  },
];
