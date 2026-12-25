/**
 * Shared geometry and ink for panel-backed UI windows.
 *
 * `ui/panel.png` is authored as a 9-slice with all decoration in the outer
 * 48 px (ART_REQUEST §8.12). Colour sampling of the source confirms it: dark
 * frame metal to x~11, a teal accent line at x~30, and flat tan plate only from
 * x~36. Content placed closer than the slice inset lands on the bezel and gets
 * visually clipped, which is what this module exists to prevent.
 *
 * Every colour below was contrast-checked against the plate (~rgb(204,160,100),
 * relative luminance ~0.388). Ratios are noted so future edits do not silently
 * reintroduce unreadable text.
 */

import { NineSliceSprite, Texture } from 'pixi.js';

/** Source-space decoration inset. Also the rendered slice size. */
export const PANEL_SLICE = 48;

/** Extra breathing room between the plate edge and content. */
export const PANEL_PAD = 22;

/** Ink palette for text sitting on the tan plate. */
export const PANEL_INK = {
  /** Primary body text. 7.1:1 */
  ink: 0x241d12,
  /** Secondary text and inactive labels. 4.8:1 */
  inkDim: 0x3f382b,
  /** Tertiary detail lines. 4.4:1 */
  inkMuted: 0x453d2e,
  /** Section headings; deep oxide red. 4.7:1 */
  heading: 0x6d1f18,
  /** Accent/footer text; deep teal. 5.2:1 */
  accent: 0x123c42,
  /** Teal used for active-state underlines and borders (decoration only). */
  active: 0x0f6169,
  /** Gold reserved for values/prices on light button art. 3.4:1 — large text only. */
  gold: 0x6d4d0c,
  /** Text over the dark pressed button frame. */
  onDark: 0xcfc6ab,
  /** Unaffordable price over the dark pressed button frame. */
  redOnDark: 0xe47365,
} as const;

/**
 * Ink for HUD elements drawn over the world on a dark scrim, rather than on the
 * tan panel plate. Distinct from `PANEL_INK` above: that palette is dark text
 * for a light background, this one is light text for a dark one.
 */
export const HUD_INK = {
  teal: 0x2dbcbc,
  gold: 0xf3bf42,
  red: 0xcc4334,
  paper: 0xf2eedb,
  /** Backing wash so HUD text stays legible over pale sand and bright water. */
  scrim: 0x0d0f0e,
} as const;

export interface PanelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Safe content rectangle inside a panel of the given rendered size.
 *
 * With a true 9-slice the decoration stays exactly `PANEL_SLICE` thick at any
 * size, so the usable interior is simply the panel minus the slice on each
 * side, minus padding.
 */
export function panelBox(width: number, height: number): PanelBox {
  const inset = PANEL_SLICE + PANEL_PAD;
  return {
    x: inset,
    y: inset,
    width: Math.max(0, width - inset * 2),
    height: Math.max(0, height - inset * 2),
  };
}

/**
 * Builds a panel background that scales without distorting its corners.
 * Replaces stretching `panel.png` as a plain sprite.
 */
export function makePanel(texture: Texture, width: number, height: number): NineSliceSprite {
  const panel = new NineSliceSprite({
    texture,
    leftWidth: PANEL_SLICE,
    topHeight: PANEL_SLICE,
    rightWidth: PANEL_SLICE,
    bottomHeight: PANEL_SLICE,
  });
  panel.width = width;
  panel.height = height;
  return panel;
}
