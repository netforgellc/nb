import type { ShellDesign } from './sim';

const GOLD = 0xffa63a;
/** Ready-made shells for the proof. The workshop will let players make their own. */
export const SHELLS: ShellDesign[] = [
  {
    name: 'Red Peony',
    lift: 60,
    fuse: 2.8,
    layers: [
      { count: 260, layout: 'sphere', speed: 54, drag: 1.55, burn: 2.3, color: 0xff1208, trail: 0, size: 0.95 },
      { count: 70, layout: 'sphere', speed: 22, drag: 1.55, burn: 2, color: 0xffc26a, trail: 0, size: 0.8 },
    ],
  },
  {
    name: 'Gold Willow',
    lift: 62,
    fuse: 2.9,
    layers: [
      { count: 150, layout: 'sphere', speed: 36, drag: 1.1, burn: 4.6, color: GOLD, colorTo: 0xff7a1c, trail: 2, size: 0.55 },
    ],
  },
  {
    name: 'Crackling Chrysanthemum',
    lift: 60,
    fuse: 2.8,
    layers: [
      { count: 200, layout: 'sphere', speed: 52, drag: 1.4, burn: 2.3, color: 0x1f55ff, colorTo: 0xd020ff, trail: 0.75, crackle: true, size: 0.8 },
    ],
  },
  {
    name: 'Emerald Ring',
    lift: 60,
    fuse: 2.8,
    layers: [
      { count: 72, layout: 'ring', speed: 58, drag: 1.5, burn: 2.7, color: 0x0cff48, trail: 0.4, size: 1 },
      { count: 90, layout: 'sphere', speed: 24, drag: 1.5, burn: 3.4, color: 0xe8efff, trail: 0, strobe: true, size: 0.9 },
    ],
  },
  {
    name: 'Three More Things',
    lift: 63,
    fuse: 2.9,
    layers: [
      { count: 130, layout: 'sphere', speed: 42, drag: 1.4, burn: 1.7, color: 0xffb42c, trail: 0.7, size: 0.7 },
    ],
    inserts: {
      count: 3,
      delay: 0.95,
      speed: 26,
      layers: [
        { count: 110, layout: 'sphere', speed: 33, drag: 1.6, burn: 1.9, color: 0x9a28ff, colorTo: 0x18c8ff, trail: 0, size: 0.85 },
      ],
    },
  },
];
