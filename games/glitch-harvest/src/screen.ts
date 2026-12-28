// Parts of the screen that are drawn in code: the segment clock and the icons on the chips.
import type { Offer } from './chips';

const svg = (box: string, inner: string) => `<svg viewBox="${box}" aria-hidden="true">${inner}</svg>`;

// The seven bars of a digit: across at three heights, and four upright ones.
const across = (y: number) => `M9 ${y}l4-4h18l4 4-4 4H13z`;
const upright = (x: number, y: number) => `M${x} ${y}l4 4v20l-4 4-4-4V${y + 4}z`;
const BARS = [across(6), upright(37, 8), upright(37, 40), across(70), upright(7, 40), upright(7, 8), across(38)];
const LIT = ['012345', '12', '01346', '01236', '1256', '02356', '023456', '012', '0123456', '012356'];

/** Two digits with their unlit bars showing faintly. */
export class SegmentClock {
  private bars: SVGPathElement[];
  private shown = '';
  constructor(host: HTMLElement) {
    const digit = (x: number) => `<g transform="translate(${x} 0) skewX(-5)">${BARS.map((d) => `<path d="${d}"/>`).join('')}</g>`;
    host.innerHTML = svg('0 0 102 76', digit(6) + digit(56));
    this.bars = [...host.querySelectorAll('path')];
  }
  set(n: number): void {
    const words = String(Math.min(99, n)).padStart(2, ' ');
    if (words === this.shown) return;
    this.shown = words;
    this.bars.forEach((b, i) => b.classList.toggle('on', (LIT[Number(words[Math.floor(i / 7)])] ?? '').includes(String(i % 7)) && words[Math.floor(i / 7)] !== ' '));
  }
}

const ICONS: Record<Offer, string> = {
  magnet: '<path d="M6 4v8a6 6 0 0 0 12 0V4M4 4h4M16 4h4M4 8h4M16 8h4"/>',
  motor: '<circle cx="12" cy="12" r="4"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.200 16.200l2.200 2.200M18.400 5.600l-2.200 2.200M7.800 16.200l-2.200 2.200"/>',
  double: '<path d="M3 16L13 6M8 6h5v5M10 20l10-10M15 10h5v5"/>',
  crystal: '<circle cx="12" cy="13" r="8"/><path d="M12 8.500V13l3 2M9.500 2.500h5"/>',
  stems: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM12 16v-6M12 12c0-2 1.500-3 3.500-3 0 2-1.500 3-3.500 3"/>',
  glue: '<path d="M12 3c4 5 6 7.500 6 11a6 6 0 0 1-12 0c0-3.500 2-6 6-11zM9.500 14.500a2.500 2.500 0 0 0 2.500 2.500"/>',
  arm: '<path d="M3 12h2l2-5 3 10 3-10 3 10 2-5h3M19 9l3 3-3 3"/>',
  refund: '<path d="M8 4L4 8l4 4M4 8h10a6 6 0 0 1 0 12H8"/>',
  grip: '<rect x="3" y="6" width="18" height="12" rx="6"/><path d="M8 6v3M12 6v3M16 6v3M8 15v3M12 15v3M16 15v3"/>',
  points: '<path d="M12 3l2.700 5.800 6.300.700-4.700 4.300 1.300 6.200L12 16.900 6.400 20l1.300-6.200L3 9.500l6.300-.700z"/>',
  seconds: '<path d="M6 3h12M6 21h12M7.500 3c0 5 3 6 4.500 9-1.500 3-4.500 4-4.500 9M16.500 3c0 5-3 6-4.500 9 1.500 3 4.500 4 4.500 9"/>',
};
export const icon = (o: Offer) => svg('0 0 24 24', ICONS[o]);
