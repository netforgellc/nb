// Small one-color drawings for the display and the menus, 24 by 24. They take the color of the text around them.
const PATHS = {
  armor: '<path d="M12 2 4 5v6c0 5 3.4 9 8 11 4.6-2 8-6 8-11V5z"/>',
  fuel: '<path d="M4 3h10v18H4zM6 5v5h6V5z" fill-rule="evenodd"/><path d="M15 8l3 2.5V18a1.6 1.6 0 0 0 3.2 0V9.5L17.5 5l-1.2 1.2 2 2" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  gun: '<path d="M3 9c0-3 1.2-6 2.2-6S7.400 6 7.400 9v12H3zM9.800 9c0-3 1.200-6 2.200-6s2.200 3 2.200 6v12H9.800zM16.600 9c0-3 1.200-6 2.200-6S21 6 21 9v12h-4.400z"/>',
  rocket: '<path d="M12 1.500c2.400 2.500 3 5 3 7.500v7l3 4v2.500l-4-2h-4l-4 2V20l3-4V9c0-2.500.600-5 3-7.500z"/>',
  missile: '<path d="M22 2l-3.500 1L8 13.500 4 13l-2 2 4 1.500L7.500 18 9 22l2-2-.500-4L21 5.500zM16 14l-2.500 2.500 2 2L19 17zM8 6L5.500 8.500l2 2L10 8z"/>',
  air: '<path d="M11 2h2v6l8 4v2l-8-1.500V18l3 2v2l-4-1-4 1v-2l3-2v-5.500L3 14v-2l8-4z"/>',
  flare: '<path d="M12 1l2 7 6-4-4 6 7 2-7 2 4 6-6-4-2 7-2-7-6 4 4-6-7-2 7-2-4-6 6 4z"/>',
  home: '<path d="M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22zm0 2.600a8.400 8.400 0 1 1 0 16.800 8.400 8.400 0 0 1 0-16.800zM7.600 7h2.600v3.700h3.600V7h2.600v10h-2.600v-3.800h-3.600V17H7.600z" fill-rule="evenodd"/>',
  heli: '<path d="M2 4h16v1.800h-7V8c4 0 7 2.500 7 6v1.500H9L6.500 12H3L2 8h1.500l1 1.500H9.200V5.800H2zM8 17h1.600v2H16v-2h1.600v2H20v1.800H6V19h2z"/>',
  completed: '<path d="M3 12l2-2 5 5L19 6l2 2-11 11z"/>',
  destroy: '<path d="M11 1h2v4.100A7 7 0 0 1 18.900 11H23v2h-4.100A7 7 0 0 1 13 18.900V23h-2v-4.100A7 7 0 0 1 5.100 13H1v-2h4.100A7 7 0 0 1 11 5.100zm1 6a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" fill-rule="evenodd"/>',
  rescue: '<path d="M11 1h2v5h-2z"/><circle cx="12" cy="9" r="2.600"/><path d="M4 7l5 5.500h6L20 7l1.700 1.500L16 15v8h-2.800v-5h-2.400v5H8v-8L2.300 8.500z"/>',
  hunt: '<path d="M5 8l2-4h10l2 4 3 2v7h-2v3h-3v-3H7v3H4v-3H2v-7zm2.500 0h9l-1-2h-7zM4.500 11v2.500h3V11zm12 0v2.500h3V11z" fill-rule="evenodd"/>',
  protect: '<path d="M12 2l10 8h-3v11H5V10H2zm-1.200 9v2.700H8v2.600h2.800V19h2.400v-2.700H16v-2.600h-2.800V11z" fill-rule="evenodd"/>',
  capture: '<path d="M11 1h2v4.200l5 3.800h3v13H3V9h3l5-3.800zm1 6L9.500 9h5zM5.500 11.500V19L10 15.200zm13 0L14 15.200 18.500 19zM7 11.500l5 4 5-4zM7.500 19.500h9L12 16z" fill-rule="evenodd"/>',
  escort: '<path d="M11 2h2v3h4v6l4 1.500-2.500 6.500c-1.500 0-2-1-3.200-1s-1.800 1-3.300 1-2-1-3.300-1-1.700 1-3.200 1L3 12.500 7 11V5h4zM9 7v3.300l3-1 3 1V7zM3 20.500c2 0 2.500-1 4.500-1s2.500 1 4.500 1 2.500-1 4.500-1 2.500 1 4.500 1v2c-2 0-2.500-1-4.500-1s-2.500 1-4.500 1-2.500-1-4.500-1-2.500 1-4.500 1z" fill-rule="evenodd"/>',
  special: '<path d="M12 1.500l3.200 6.700 7.300 1-5.300 5.100 1.300 7.300L12 18l-6.500 3.600 1.300-7.300L1.500 9.200l7.300-1z"/>',
  final: '<path d="M12 1l11 11-11 11L1 12zm-1.300 5l.400 7.500h1.800l.400-7.500zM12 15a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z" fill-rule="evenodd"/>',
  repair: '<path d="M21.500 6.200a6 6 0 0 1-8 6.900L6.600 20a2.400 2.400 0 0 1-3.400-3.400l6.900-6.900A6 6 0 0 1 17 1.700l-3.400 3.400.600 3.900 3.900.600z"/>',
  map: '<path d="M2 5l6-2.500 8 3L22 3v16l-6 2.500-8-3L2 21zm7 .200v11.500l6 2.200V7.400z" fill-rule="evenodd"/>',
};
export type Icon = keyof typeof PATHS;
export const icon = (name: Icon): string => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${PATHS[name]}</svg>`;
const drawn = new Map<Icon, Path2D[]>();
/** The same drawing on a canvas, filled, `size` across with its middle at x, y. */
export function stamp(p: CanvasRenderingContext2D, name: Icon, x: number, y: number, size: number): void {
  let l = drawn.get(name);
  if (!l) drawn.set(name, (l = [...PATHS[name].matchAll(/<path d="([^"]+)"/g)].map((m) => new Path2D(m[1]))));
  p.save();
  p.translate(x - size / 2, y - size / 2);
  p.scale(size / 24, size / 24);
  for (const q of l) p.fill(q, 'evenodd');
  p.restore();
}
