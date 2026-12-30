// One entry per cartridge. To add a game: add an entry here, a picture in public/art/<slug>.svg,
// and a link in the plain list in public/index.html. `npm test` checks that all three agree.
//
//   bg, glow        label background and title colors
//   shell           cartridge plastic
//   desk, handheld  background and shell color of the handheld while this game is in it
//   keys            which keyboard key each console button presses in this game
//   start, pause    key for the START button (used when the game has no menu button on screen)
//   help            what the console's buttons do, shown under the handheld
//   out             release date. The cartridge wears a NEW sticker for a month. The games the site
//                   opened with have none, unless they were rebuilt since.
//   dusty           needs a good blow before it works
//   fill            takes over the whole window; the game sends the message 'nb:exit' to leave
/** Does this cartridge still wear its NEW sticker? */
export const isNew = (game, now = Date.now()) => {
  const days = (now - Date.parse(game.out)) / 864e5;
  return days > -1 && days < 30;
};

// Newest first.
const ALL = [
  {
    slug: 'nice-things',
    out: '2026-12-29',
    no: 'NB-009',
    name: ['Nice', 'Things'],
    tag: 'A dainty bull, a posh china shop, and the bill.',
    bg: '#5e1b38',
    glow: '#ffe0b8',
    shell: '#e59bab',
    desk: '#f2b9a6',
    handheld: '#b4506a',
    fill: true,
    keys: { a: 'Space', b: 'KeyQ', l: 'KeyE', r: 'KeyE' },
    pause: 'Escape',
    help: [
      ['Walk', 'D-pad'],
      ['Charge', 'Hold A'],
      ['Toss', 'B'],
      ['Kick', 'L or R'],
    ],
  },
  {
    slug: 'last-brick-standing',
    out: '2026-12-28',
    no: 'NB-008',
    name: ['Last Brick', 'Standing'],
    tag: 'Get the ball in behind the wall and let it run wild.',
    bg: '#26123f',
    glow: '#ffb04a',
    shell: '#d3bf9a',
    desk: '#e8c79a',
    handheld: '#a8523a',
    fill: true,
    keys: { a: 'Space', b: 'Enter' },
    pause: 'Escape',
    help: [
      ['Move', 'D-pad'],
      ['Launch', 'A'],
      ['Choose', 'B'],
      ['Pause', 'Start'],
    ],
  },
  {
    slug: 'glitch-harvest',
    out: '2026-12-28',
    no: 'NB-005',
    name: ['Glitch', 'Harvest'],
    tag: 'Haul the fruit. Mind the bugs.',
    bg: '#07281b',
    glow: '#b4ff39',
    shell: '#3f8f5a',
    desk: '#a9d85a',
    handheld: '#23806a',
    fill: true,
    keys: { a: 'Space' },
    pause: 'Escape',
    help: [
      ['Drive', 'D-pad'],
      ['Throw', 'A'],
      ['Pause', 'Start'],
    ],
  },
  {
    slug: 'apache-thunder',
    out: '2026-12-27',
    no: 'NB-004',
    name: ['Apache', 'Thunder'],
    tag: 'Break their network, bring our people home, sink the warship.',
    bg: '#16201f',
    glow: '#e0b872',
    shell: '#5d6547',
    desk: '#6fb3b0',
    handheld: '#6a6f45',
    fill: true,
    keys: { a: 'Space', b: 'KeyE', l: 'KeyQ', r: 'KeyF' },
    pause: 'Escape',
    help: [
      ['Fly', 'D-pad'],
      ['Gun', 'A'],
      ['Rockets', 'B'],
      ['Missiles', 'L'],
      ['Flares', 'R'],
    ],
  },
  {
    slug: 'yeti-or-not',
    out: '2026-12-26',
    no: 'NB-007',
    name: ['Yeti', 'or Not'],
    tag: 'Ski fast, land tricks, and listen for footsteps.',
    bg: '#16305c',
    glow: '#a9e4ff',
    shell: '#3f86c4',
    desk: '#a8cfe8',
    handheld: '#2f6aa3',
    fill: true,
    keys: { a: 'Space', b: 'KeyE' },
    pause: 'Escape',
    help: [
      ['Ski', 'D-pad'],
      ['Jump', 'A'],
      ['Grab', 'B'],
      ['Pause', 'Start'],
    ],
  },
  {
    slug: 'skyburst',
    out: '2026-12-26',
    no: 'NB-006',
    name: ['Sky', 'burst'],
    tag: 'Build it, light it, and run!',
    bg: '#7d1712',
    glow: '#ffc64a',
    shell: '#b3261e',
    desk: '#e8b04a',
    handheld: '#8f1f1a',
    fill: true,
    keys: { a: 'KeyE', b: 'KeyQ', l: 'KeyF', r: 'KeyR' },
    pause: 'Escape',
    help: [
      ['Walk', 'D-pad'],
      ['Use', 'A'],
      ['Other', 'B'],
    ],
  },
  {
    slug: 'scorched-earth',
    no: 'NB-001',
    name: ['Scorched', 'Earth'],
    tag: 'Read the wind, pick your angle, then flatten their hill.',
    bg: '#0a0f2c',
    glow: '#ffb35c',
    shell: '#4a4d57',
    desk: '#e39a4c',
    handheld: '#3d5490',
    keys: { a: 'Space', b: 'Tab', l: 'KeyA', r: 'KeyD' },
    pause: 'Escape',
    help: [
      ['Aim', '← →'],
      ['Power', '↑ ↓'],
      ['Fire', 'A'],
      ['Weapon', 'B'],
    ],
  },
  {
    slug: 'neon-drift',
    no: 'NB-002',
    name: ['Neon', 'Drift'],
    tag: 'Endless synthwave highway. Chain the near misses.',
    bg: '#0b0f1a',
    glow: '#45e0ff',
    shell: '#7a2f86',
    desk: '#e06fc0',
    handheld: '#5a3aa0',
    keys: { a: 'Space', b: 'KeyM' },
    start: 'Enter',
    help: [
      ['Steer', '← →'],
      ['Speed', '↑ ↓'],
      ['Mute', 'B'],
    ],
  },
  {
    slug: 'hot-diggity-dog',
    no: 'NB-003',
    name: ['Hot Diggity', 'Dog'],
    tag: 'Eat. Grow. Outrun the pack. Mind the fence.',
    bg: '#2e2113',
    glow: '#ffb627',
    shell: '#c2461c',
    desk: '#eebb45',
    handheld: '#b8431f',
    keys: { a: 'Space', b: 'KeyM' },
    pause: 'Escape',
    help: [
      ['Steer', 'D-pad'],
      ['Boost', 'A'],
      ['Sound', 'B'],
      ['Pause', 'Start'],
    ],
  },
];

/** The phone app (app/) carries only some of the games. The site has them all. */
export const GAMES = globalThis.nbApp ? ALL.filter((g) => globalThis.nbApp.games.includes(g.slug)) : ALL;
