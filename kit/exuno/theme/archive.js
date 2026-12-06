// The Noah Protocol: theme "Ex Uno archive". A recovered-archive look built from the documented style only (no
// image, logo or insignia is copied): black starfield ground, cyan accent, deep teal surfaces, alert red, Oxanium
// display over Fira Sans Light, spaced capitals for labels, bracketed corners and a cyan left rule on panels.
// Extra paint (starfield, grain, scanlines, HUD slashes, rings) lives in exuno/css/archive.css.
//
// Palette notes (WCAG AA drives these; the documented values are in brackets):
//   accent        #73dddd  exactly the documented cyan.
//   surfaceRaised #133034  [#193c40] darkened slightly so alert text on it reaches 4.5:1; #193c40 itself is kept
//                          for lineFaint, where no contrast minimum applies.
//   alert         #ff5a46  [#d51707] lightened: #d51707 is only ~3.5:1 on the black ground and ~2.2:1 on teal.
//   surface       #0a1a1c  a near-black teal between the ground and the raised teal.
// Globe style 'dots': the documented globe is a cyan wireframe with a dotted grid, so the graticule is dotted and
// the limb stays a solid cyan line.
export default {
  id: 'exuno-archive',
  name: 'Ex Uno archive',
  color: {
    bg: '#040607', surface: '#0a1a1c', surfaceRaised: '#133034', line: '#4fa9ab', lineFaint: '#193c40',
    text: '#e4f1f0', textDim: '#9dbcbc', accent: '#73dddd', onAccent: '#041012',
    ok: '#7fe0a0', warn: '#f0c75a', alert: '#ff5a46', info: '#a9c4ff', focus: '#e8fbfb',
    globeLine: '#3e8f92', globeLimb: '#73dddd', globeFill: '#06100f', orbit: '#ff5a46',
  },
  font: {
    body: '"Fira Sans", "Helvetica Neue", Arial, sans-serif',
    display: 'Oxanium, "Fira Sans", "Helvetica Neue", Arial, sans-serif',
    mono: '"Fira Mono", ui-monospace, Menlo, "DejaVu Sans Mono", monospace',
    size: 15, scale: 1.2, weightBody: 300, weightDisplay: 600, labelCase: 'upper', labelTracking: 0.16,
  },
  line: { hair: 1, thin: 1, bold: 2, dash: [2, 4] },
  shape: { radius: 0, corner: 'bracket', panelBorder: 'left', density: 'regular' },
  motion: { fast: 80, slow: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
  globe: { graticule: 15, style: 'dots', fill: true },
  wording: {
    'console.title': 'NOAH PROTOCOL // LIFT OPERATIONS', 'console.clock': 'UTC', 'console.schedule': 'Lift manifest',
    'console.sites': 'Launch sites', 'console.map': 'Orbital track', 'console.log': 'Intercept log', 'console.detail': 'Lift file',
    'console.hold': 'Hold lift', 'console.release': 'Release hold', 'console.next': 'Next lift', 'console.prev': 'Previous lift',
    'console.zoomIn': 'Close in', 'console.zoomOut': 'Pull back', 'console.help': 'Key index', 'console.theme': 'Display',
    'console.empty': 'No lift selected',
    'sched.vehicle': 'Lifter', 'sched.site': 'Site', 'sched.window': 'Window', 'sched.status': 'Status', 'sched.berths': 'Pax',
    'status.ready': 'Cleared', 'status.hold': 'Holding', 'status.flying': 'Ascending', 'status.done': 'In orbit', 'status.scrubbed': 'Scrubbed',
    'file.ref': 'File', 'file.source': 'Originator', 'file.release': 'Classification', 'file.date': 'Recovered',
    'file.pages': 'Sheet {n} of {total}', 'file.open': 'Open file', 'file.close': 'Close file',
    'file.prev': 'Previous sheet', 'file.next': 'Next sheet', 'file.list': 'Recovered files',
    'release.open': 'Unclassified', 'release.staff': 'Confidential', 'release.restricted': 'Eyes only',
    'person.title': 'Citizen dossier', 'person.age': 'Age', 'person.trade': 'Assigned role', 'person.home': 'Location',
    'person.household': 'Dependants', 'person.berth': 'Berth', 'person.notes': 'Status', 'person.prev': 'Previous dossier',
    'person.next': 'Next dossier', 'person.unassigned': 'Unallocated', 'person.list': 'Selection roll',
    'map.title': 'Orbital track', 'map.sites': 'Sites', 'map.orbits': 'Orbits', 'map.reset': 'Reset view', 'map.lat': 'Lat', 'map.lon': 'Lon',
    'lines.title': 'Instrument lines', 'lines.less': 'Less', 'lines.more': 'More',
    'gallery.title': 'UN Joint Space Command // Noah Protocol', 'gallery.screens': 'Consoles',
    'gallery.fiction': 'Fan-made demo: all names, people, sites and records are invented sample data',
  },
};
