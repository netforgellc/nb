// One entry per cartridge. To add a game: add an entry here, a picture in public/art/<slug>.svg,
// and a link in the plain list in public/index.html. `npm test` checks that all three agree.
//
//   bg, glow        label background and title colors
//   shell           cartridge plastic
//   desk, handheld  background and shell color of the handheld while this game is in it
//   keys            which keyboard key each console button presses in this game
//   start, pause    key for the START button (used when the game has no menu button on screen)
//   help            what the console's buttons do, shown under the handheld
//   dusty           needs a good blow before it works
export const GAMES = [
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
  {
    slug: 'apache-thunder',
    no: 'NB-004',
    name: ['Apache', 'Thunder'],
    tag: 'Fly out, flatten their base, fly home rich.',
    bg: '#16201f',
    glow: '#e0b872',
    shell: '#5d6547',
    desk: '#6fb3b0',
    handheld: '#6a6f45',
    keys: { a: 'Space', b: 'KeyE', l: 'KeyQ', r: 'Tab' },
    start: 'Enter',
    help: [
      ['Fly', 'D-pad'],
      ['Chain gun', 'A'],
      ['Rockets', 'B'],
      ['Missiles', 'L'],
    ],
  },
  {
    slug: 'glitch-harvest',
    no: 'NB-005',
    name: ['Glitch', 'Harvest'],
    tag: 'Grab the fruit, dodge the skulls, buy back the clock.',
    bg: '#070d16',
    glow: '#b4ff39',
    shell: '#3f8f5a',
    desk: '#a9d85a',
    handheld: '#23806a',
    keys: { a: 'ShiftLeft', b: 'KeyP' },
    pause: 'KeyP',
    dusty: true,
    help: [
      ['Steer', 'D-pad'],
      ['Boost', 'A'],
      ['Pause', 'B'],
    ],
  },
];
