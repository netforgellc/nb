// The catalog: a big blue book with every firework in it. You press the tabs, corners and buttons printed on its pages.
import { flow } from './book';
import { OpenBook, TAB, type BookHooks, type Pen } from './openbook';
import type { Box } from './paper';
import { colorsOf, describePiece, READY, TYPES, type Piece, type PieceType } from './pieces';
import { portrait } from './portrait';
import { COLORS, WRAPS } from './recipe';
import type { Shelf } from './shelf';
import { tile } from './wraps';

export interface CatalogHooks extends BookHooks {
  /** Put a copy in the wheelbarrow. False when it is full. */
  load(p: Piece): boolean;
  /** For example "7 of 10". */
  carried(): string;
  /** Open it at the bench. `mine` is false for a ready-made one. */
  apart(p: Piece, mine: boolean): void;
  share(p: Piece): void;
  /** The wall or the list changed. */
  changed(): void;
}
const NAMES: Record<PieceType, string> = { shell: 'Shells', fountain: 'Fountains', candle: 'Candles', cake: 'Cakes', rocket: 'Rockets' };
const TABS: Record<PieceType, string> = { shell: '#a3211b', fountain: '#2a5ba8', candle: '#6b3fa0', cake: '#a8590f', rocket: '#2f6d45' };
/** What to show on each tab. */
const SHOWN = { all: 'All', mine: 'Mine', ready: 'Ready-made', starred: 'Starred' };
type Shown = keyof typeof SHOWN;
const NOTHING: Record<Shown, string> = {
  all: '',
  mine: 'Nothing of yours yet. Build one at the bench and load it, and it will be here.',
  ready: '',
  starred: 'No stars yet. Press the star on a firework to hang it over the bench.',
};
const css = (hex: number) => '#' + hex.toString(16).padStart(6, '0');

export class CatalogView extends OpenBook {
  private type: PieceType = 'shell';
  private shown: Shown = 'all';
  /** Short pages have the switch at the bottom, because they need every line. */
  private short = false;
  /** The one you are about to remove. */
  private sure = '';
  constructor(
    private shelf: Shelf,
    touch: boolean,
    protected override hooks: CatalogHooks,
  ) {
    super(touch, hooks, 'catalog', '#1d3f78');
  }
  /** Yours first, newest first, then the ready-made ones. */
  private list(): Piece[] {
    const { shown, shelf } = this;
    const all = [...(shown === 'ready' ? [] : [...shelf.mine].reverse()), ...(shown === 'mine' ? [] : READY)].filter((p) => p.type === this.type);
    return shown === 'starred' ? all.filter((p) => shelf.wall.includes(p.id)) : all;
  }
  override show(): void {
    super.show();
    this.sure = '';
  }
  get words(): string {
    return `Catalog, ${NAMES[this.type]}. ${this.message}`;
  }
  override press(id?: string): void {
    if (!(id ?? this.picked).startsWith('rm:')) this.sure = '';
    super.press(id);
  }
  protected look(): string {
    return [this.type, this.shown, this.sure, this.hooks.carried(), this.shelf.wall, this.shelf.mine.map((p) => p.id + p.name + p.wrap)].join('|');
  }
  protected override foot(pages: number): string {
    return `${super.foot(pages)}  ·  Wheelbarrow ${this.hooks.carried()}`;
  }
  protected tabs(g: Pen, w: number): string {
    const wide = w / TYPES.length;
    TYPES.forEach((t, i) => {
      const at = { x: 8 + i * wide, y: 0, w: wide - 3, h: TAB };
      this.tab(g, NAMES[t], at, TABS[t], t === this.type, Math.min(17, wide * 0.215));
      this.zone(g, `tab:${t}`, NAMES[t], at, () => {
        this.type = t;
        this.page = 0;
        this.hooks.click(true);
      });
    });
    return TABS[this.type];
  }
  protected print(g: Pen, w: number, h: number, both: boolean, px: number): number {
    this.short = both && h < 330;
    const bar = this.short ? 0 : 44;
    if (bar) this.pills(g, { x: 14, y: TAB + 11, w: Math.min(w - 28, 460), h: 40 });
    h -= bar;
    const rows = Math.min(3, Math.max(1, Math.floor(h / 132)));
    const per = rows * (both ? 2 : 1);
    const list = this.list();
    const pages = Math.max(1, Math.ceil(list.length / per));
    this.page = Math.min(this.page, pages - 1);
    const wide = both ? w / 2 : w;
    if (!list.length) {
      g.textAlign = 'center';
      g.fillStyle = '#6b4a28';
      g.font = 'italic 18px Georgia, serif';
      flow(g, NOTHING[this.shown], wide / 2, TAB + bar + h * 0.35, wide * 0.75, 25);
    }
    list.slice(this.page * per, (this.page + 1) * per).forEach((p, i) => {
      const side = Math.floor(i / rows);
      const gap = both ? 22 : 14;
      this.entry(g, p, { x: side * wide + (side ? gap : 16), y: TAB + 10 + bar + ((i % rows) * h) / rows, w: wide - gap - 16, h: h / rows - 8 }, px);
    });
    return pages;
  }
  /** The switch between everything, yours, ready-made and starred. */
  private pills(g: Pen, at: Box): void {
    const all = Object.entries(SHOWN) as [Shown, string][];
    const share = [0.8, 0.9, 1.35, 1.1].map((x) => x / 4.15);
    let { x } = at;
    all.forEach(([k, name], i) => {
      const b = { x, y: at.y, w: at.w * share[i], h: at.h };
      x += b.w;
      const on = k === this.shown;
      g.beginPath();
      g.roundRect(b.x + 2, b.y + 4, b.w - 4, b.h - 8, 16);
      g.fillStyle = on ? '#7a4a20' : '#e2cd9b';
      g.fill();
      g.strokeStyle = '#8a6a3c';
      g.lineWidth = 1.2;
      g.stroke();
      this.text(g, name, b.x + b.w / 2, b.y + b.h / 2 + 5, 14, b.w - 14, on ? '#fff3dc' : '#3a2413', 'center');
      this.zone(g, `show:${k}`, `Show: ${name}`, b, () => {
        this.shown = k;
        this.page = 0;
        this.hooks.click(true);
      });
    });
  }
  protected override strip(g: Pen, room: Box): Box {
    if (!this.short) return room;
    const w = room.w * 0.56;
    this.pills(g, { ...room, w, h: 44 });
    return { ...room, x: room.x + w + 6, w: room.w - w - 6 };
  }
  /** One firework: its picture, name, colors and buttons. */
  private entry(g: Pen, p: Piece, b: Box, px: number): void {
    const mine = this.shelf.mine.some((m) => m.id === p.id);
    const s = Math.min(b.h - 2, b.w * 0.37);
    const top = b.y + (b.h - s) / 2;
    g.drawImage(portrait(p, Math.round(s * px)), b.x, top, s, s);
    // Its wrapping paper runs down the edge of the picture
    const paper = tile(p.wrap);
    g.save();
    g.beginPath();
    g.rect(b.x, top, 9, s);
    g.clip();
    g.fillStyle = css(WRAPS[p.wrap]);
    g.fillRect(b.x, top, 9, s);
    if (paper) for (let y = 0; y < s; y += 28) g.drawImage(paper, b.x, top + y, 28, 28);
    g.restore();
    g.strokeStyle = '#3a2413';
    g.lineWidth = 1.5;
    g.strokeRect(b.x, top, s, s);
    // Share: an arrow out of a box, on the corner of the picture
    const at = { x: b.x + s - 44, y: top + s - 44, w: 44, h: 44 };
    g.fillStyle = '#f0dfbae6';
    g.beginPath();
    g.roundRect(at.x + 5, at.y + 5, 34, 34, 7);
    g.fill();
    g.strokeStyle = '#3a2413';
    g.lineWidth = 2;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    const [ax, ay] = [at.x + 22, at.y + 22];
    g.moveTo(ax - 5, ay - 2);
    g.lineTo(ax - 9, ay - 2);
    g.lineTo(ax - 9, ay + 10);
    g.lineTo(ax + 9, ay + 10);
    g.lineTo(ax + 9, ay - 2);
    g.lineTo(ax + 5, ay - 2);
    g.moveTo(ax, ay + 4);
    g.lineTo(ax, ay - 11);
    g.moveTo(ax - 5, ay - 6);
    g.lineTo(ax, ay - 11);
    g.lineTo(ax + 5, ay - 6);
    g.stroke();
    g.lineCap = 'butt';
    g.lineJoin = 'miter';
    this.zone(g, `share:${p.id}`, `Share ${p.name}`, at, () => this.hooks.share(p));

    const x = b.x + s + 12;
    const room = b.w - s - 12;
    const on = this.shelf.wall.includes(p.id);
    const roomy = b.h > 165;
    // Name, and the star that puts it on the wall
    g.textAlign = 'left';
    g.fillStyle = '#3a2413';
    let size = roomy ? 21 : 17;
    g.font = `800 ${size}px Georgia, serif`;
    const long = g.measureText(p.name).width;
    if (long > (room - 48) * 1.7) size *= ((room - 48) * 1.7) / long;
    g.font = `800 ${size}px Georgia, serif`;
    let y = flow(g, p.name, x, top + size, room - 46, size * 1.12);
    const what = describePiece(p);
    const line = `${mine ? 'Yours' : 'Ready-made'}${what === p.name ? '' : `: ${what}`}`;
    const side = room - (y - top < 46 ? 46 : 0);
    g.font = `italic ${roomy ? 14 : 12.5}px Georgia, serif`;
    const fits = g.measureText(line).width < side * 1.15; // squeezed text is worse than none
    const by = top + s - 42;
    // On short pages the name may take all the room there is
    if (y + 2 < by) this.text(g, fits ? line : mine ? 'Yours' : 'Ready-made', x, y - 1, roomy ? 14 : 12.5, side, '#6b4a28', 'left', 'italic');
    y += 9;
    if (y + 14 < by) [...new Set(colorsOf(p))].slice(0, 6).forEach((c, i) => {
      g.fillStyle = css(COLORS[c].hex);
      g.beginPath();
      g.arc(x + 7 + i * 19, y + 5, 7, 0, 7);
      g.fill();
      g.strokeStyle = '#3a2413';
      g.lineWidth = 1.2;
      g.stroke();
    });
    const star = { x: b.x + b.w - 44, y: top - 6, w: 44, h: 44 };
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 5) * Math.PI - Math.PI / 2;
      const r = i % 2 ? 6 : 13.5;
      g.lineTo(star.x + 22 + Math.cos(a) * r, star.y + 22 + Math.sin(a) * r);
    }
    g.closePath();
    g.fillStyle = on ? '#e8a820' : '#fff8e6';
    g.strokeStyle = '#3a2413';
    g.lineWidth = 1.6;
    g.fill();
    g.stroke();
    this.zone(g, `star:${p.id}`, on ? `Take ${p.name} off the wall` : `Put ${p.name} on the wall`, star, () => {
      const ok = this.shelf.star(p.id);
      this.message = !ok ? 'The wall is full. Take a star off another one first.' : on ? 'Taken off the wall.' : 'On the wall, over the bench.';
      if (ok) this.hooks.changed();
      this.hooks.click(ok);
    });

    // Buttons along the bottom
    const bin = mine ? 46 : 0;
    const each = room - bin - 6 - (bin ? 6 : 0);
    const button = (id: string, text: string, at: number, wide: number, back: string, ink: string, label: string, go: () => void) => {
      const z = { x: at, y: by, w: wide, h: 42 };
      g.fillStyle = back;
      g.strokeStyle = '#3a2413';
      g.lineWidth = 1.2;
      g.beginPath();
      g.roundRect(z.x, z.y, z.w, z.h, 7);
      g.fill();
      g.stroke();
      this.text(g, text, at + wide / 2, by + 26, 15, wide - 10, ink, 'center');
      this.zone(g, `${id}:${p.id}`, label, z, go);
    };
    button('load', 'Load', x, each * 0.42, '#b3261e', '#fff3dc', `Load ${p.name}`, () => {
      const ok = this.hooks.load(p);
      this.message = ok ? `${p.name} is in the wheelbarrow (${this.hooks.carried()}).` : 'The wheelbarrow is full.';
      this.hooks.click(ok);
    });
    button('apart', 'Take apart', x + each * 0.42 + 6, each * 0.58, '#e2cd9b', '#3a2413', `Take ${p.name} apart`, () => this.hooks.apart(p, mine));
    if (!mine) return;
    const sure = this.sure === p.id;
    button('rm', sure ? 'Sure?' : '', b.x + b.w - bin, bin, sure ? '#b3261e' : '#e2cd9b', sure ? '#fff3dc' : '#3a2413', sure ? 'Yes, remove it' : `Remove ${p.name}`, () => {
      this.sure = sure ? '' : p.id;
      if (sure) {
        this.shelf.remove(p.id);
        this.hooks.changed();
      }
      this.message = sure ? `${p.name} is gone.` : `Remove ${p.name}? Press again.`;
      this.hooks.click(true);
    });
    if (sure) return;
    // A little bin
    const [cx, cy] = [b.x + b.w - bin / 2, by + 21];
    g.strokeStyle = '#3a2413';
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(cx - 9, cy - 7);
    g.lineTo(cx + 9, cy - 7);
    g.moveTo(cx - 3, cy - 10);
    g.lineTo(cx + 3, cy - 10);
    g.moveTo(cx - 7, cy - 7);
    g.lineTo(cx - 5.5, cy + 10);
    g.lineTo(cx + 5.5, cy + 10);
    g.lineTo(cx + 7, cy - 7);
    g.moveTo(cx - 2.2, cy - 3);
    g.lineTo(cx - 1.8, cy + 6);
    g.moveTo(cx + 2.2, cy - 3);
    g.lineTo(cx + 1.8, cy + 6);
    g.stroke();
  }
}
