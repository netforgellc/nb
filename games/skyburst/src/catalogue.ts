// The catalogue: a big blue book with every firework in it. You press the tabs, corners and buttons printed on its pages.
import { flow } from './book';
import { Held, type Box } from './paper';
import { colorsOf, describePiece, READY, TYPES, type Piece, type PieceType } from './pieces';
import { portrait } from './portrait';
import { COLORS, WRAPS } from './recipe';
import type { Shelf } from './shelf';
import { tile } from './wraps';

export interface CatalogueHooks {
  /** Put a copy in the wheelbarrow. False when it is full. */
  load(p: Piece): boolean;
  /** For example "7 of 10". */
  carried(): string;
  /** Open it at the bench. `mine` is false for a ready-made one. */
  apart(p: Piece, mine: boolean): void;
  close(): void;
  /** The wall or the list changed. */
  changed(): void;
  /** Something was pressed. */
  click(ok: boolean): void;
}
interface Zone extends Box {
  id: string;
  label: string;
  go(): void;
}
const NAMES: Record<PieceType, string> = { shell: 'Shells', fountain: 'Fountains', candle: 'Candles', cake: 'Cakes', rocket: 'Rockets' };
const TABS: Record<PieceType, string> = { shell: '#a3211b', fountain: '#2a5ba8', candle: '#6b3fa0', cake: '#a8590f', rocket: '#2f6d45' };
const TAB = 46;
const FOOT = 50;
const css = (hex: number) => '#' + hex.toString(16).padStart(6, '0');

export class CatalogueView extends Held {
  private type: PieceType = 'shell';
  private page = 0;
  /** The line at the bottom, when there is something to say. */
  private message = '';
  /** The one you are about to remove. */
  private sure = '';
  private zones: Zone[] = [];
  private picked = '';
  private open = false;
  private box: Box = { x: 0, y: 0, w: 1, h: 1 };
  private drawn = '';
  constructor(
    private shelf: Shelf,
    private touch: boolean,
    private hooks: CatalogueHooks,
  ) {
    super();
  }
  /** Yours first, newest first, then the ready-made ones. */
  private list(): Piece[] {
    return [...[...this.shelf.mine].reverse(), ...READY].filter((p) => p.type === this.type);
  }
  show(): void {
    this.message = this.sure = this.picked = '';
    this.drawn = '';
  }
  /** What the page says, for people who can't see it. */
  get words(): string {
    return `Catalogue, ${NAMES[this.type]}. ${this.message}`;
  }

  // ---------- pressing ----------
  /** What is at this point of the window: a button, -1 for plain paper, or null for outside the book. */
  hit(x: number, y: number): string | -1 | null {
    if (!this.open || this.up < 0.6) return null;
    const { box } = this;
    const [px, py] = [x - box.x, y - box.y];
    if (px < 0 || py < 0 || px > box.w || py > box.h) return null;
    return this.zones.find((z) => px >= z.x && px <= z.x + z.w && py >= z.y && py <= z.y + z.h)?.id ?? -1;
  }
  hover(id: string): void {
    this.picked = id;
  }
  /** Step through the buttons, for keys and gamepads. */
  next(by: number): void {
    const i = this.zones.findIndex((z) => z.id === this.picked);
    this.picked = this.zones[(i < 0 ? (by > 0 ? 0 : this.zones.length - 1) : i + by + this.zones.length) % this.zones.length]?.id ?? '';
  }
  get chosen(): string {
    return this.zones.find((z) => z.id === this.picked)?.label ?? 'Choose with F and R';
  }
  press(id = this.picked): void {
    const z = this.zones.find((o) => o.id === id);
    if (!z) return;
    this.picked = id;
    if (!id.startsWith('rm:')) this.sure = '';
    this.message = '';
    z.go();
  }
  /** The middle of a button, in window pixels. Used by the automatic checks. */
  spot(id: string): [number, number] | null {
    const z = this.zones.find((o) => o.id === id);
    return z ? [this.box.x + z.x + z.w / 2, this.box.y + z.y + z.h / 2] : null;
  }

  // ---------- drawing ----------
  update(dt: number, open: boolean, fov: number, calm: boolean): void {
    this.open = open;
    if (!this.lift(dt, open, calm)) return;
    const [W, H] = [innerWidth, innerHeight];
    const tall = H > W;
    // Clear of the menu button in the top right corner
    const room: Box = tall ? { x: 6, y: 66, w: W - 12, h: H - 78 } : this.touch ? { x: 10, y: 6, w: W - 82, h: H - 12 } : { x: 70, y: 12, w: W - 140, h: H - 24 };
    const h = Math.min(room.h, tall ? 900 : 720);
    const w = Math.min(room.w, tall ? h * 0.8 : Math.max(h * 1.5, 780), tall ? 640 : 1080);
    this.box = { x: room.x + (room.w - w) / 2, y: room.y + (room.h - h) / 2, w, h };
    const look = [W, H, this.type, this.page, this.message, this.sure, this.picked, this.hooks.carried(), this.shelf.wall, this.shelf.mine.map((p) => p.id + p.name + p.wrap)].join('|');
    if (look !== this.drawn) {
      this.drawn = look;
      this.draw(w, h, !tall);
    }
    this.place(this.box, fov, 0, true);
  }
  private draw(w: number, h: number, both: boolean): void {
    const px = Math.min(2, Math.max(1, devicePixelRatio));
    this.canvas.width = Math.round(w * px);
    this.canvas.height = Math.round(h * px);
    const g = this.canvas.getContext('2d')!;
    g.scale(px, px);
    this.zones = [];
    const inner = h - TAB - FOOT;
    const rows = Math.min(3, Math.max(1, Math.floor(inner / 132)));
    const per = rows * (both ? 2 : 1);
    const list = this.list();
    const pages = Math.max(1, Math.ceil(list.length / per));
    this.page = Math.min(this.page, pages - 1);

    // Tabs sticking out of the top
    const shut = 48;
    const tab = (w - 16 - shut) / TYPES.length;
    TYPES.forEach((t, i) => {
      const on = t === this.type;
      const at = { x: 8 + i * tab, y: 0, w: tab - 3, h: TAB };
      g.fillStyle = TABS[t];
      g.beginPath();
      g.roundRect(at.x, on ? 0 : 7, at.w, TAB + 10, 8);
      g.fill();
      if (!on) {
        g.fillStyle = '#0005';
        g.fill();
      }
      this.text(g, NAMES[t], at.x + at.w / 2, on ? 29 : 32, Math.min(17, tab * 0.215), at.w - 8, '#fff6e0', 'center');
      this.zone(g, `tab:${t}`, NAMES[t], at, () => {
        this.type = t;
        this.page = 0;
        this.hooks.click(true);
      });
    });
    const x = { x: w - shut - 6, y: 0, w: shut, h: TAB };
    g.fillStyle = '#3a2413';
    g.beginPath();
    g.roundRect(x.x, 7, x.w, TAB + 10, 8);
    g.fill();
    this.text(g, '✕', x.x + x.w / 2, 34, 20, 40, '#fff6e0', 'center');
    // Cover, then paper
    g.fillStyle = '#1d3f78';
    g.beginPath();
    g.roundRect(0, TAB - 2, w, h - TAB + 2, 8);
    g.fill();
    g.fillStyle = '#f0dfba';
    g.fillRect(6, TAB + 3, w - 12, h - TAB - 9);
    g.fillStyle = TABS[this.type];
    g.fillRect(6, TAB + 3, w - 12, 4);
    if (both) {
      const fold = g.createLinearGradient(w / 2 - 34, 0, w / 2 + 34, 0);
      fold.addColorStop(0, '#3a241300');
      fold.addColorStop(0.5, '#3a241360');
      fold.addColorStop(1, '#3a241300');
      g.fillStyle = fold;
      g.fillRect(w / 2 - 34, TAB + 3, 68, h - TAB - 9);
    }
    const wide = both ? w / 2 : w;
    list.slice(this.page * per, (this.page + 1) * per).forEach((p, i) => {
      const side = Math.floor(i / rows);
      const gap = both ? 22 : 14;
      this.entry(g, p, { x: side * wide + (side ? gap : 16), y: TAB + 10 + ((i % rows) * inner) / rows, w: wide - gap - 16, h: inner / rows - 8 }, px);
    });

    // Turned-up corners
    const y = h - FOOT;
    const corner = (id: string, label: string, right: boolean, to: number) => {
      const at = { x: right ? w - 6 - 92 : 6, y: y - 2, w: 92, h: FOOT - 4 };
      g.fillStyle = '#dcc692';
      g.beginPath();
      const [a, b] = right ? [w - 6, w - 46] : [6, 46];
      g.moveTo(a, h - 6 - 40);
      g.lineTo(b, h - 6);
      g.lineTo(a, h - 6);
      g.fill();
      this.text(g, label, right ? w - 24 : 24, y + 30, 15, 70, '#3a2413', right ? 'right' : 'left');
      this.zone(g, id, label, at, () => {
        this.page = to;
        this.hooks.click(true);
      });
    };
    if (this.page > 0) corner('prev', '‹ Back', false, this.page - 1);
    if (this.page < pages - 1) corner('next', 'Next ›', true, this.page + 1);
    this.text(g, this.message || `Page ${this.page + 1} of ${pages}  ·  Wheelbarrow ${this.hooks.carried()}`, w / 2, y + 30, 14, w - 210, this.message ? '#a3211b' : '#6b4a28', 'center');
    this.zone(g, 'close', 'Close the catalogue', x, () => this.hooks.close());
    this.printed();
  }
  /** One firework: its picture, name, colors and buttons. */
  private entry(g: CanvasRenderingContext2D, p: Piece, b: Box, px: number): void {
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
  private text(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, room: number, ink: string, align: CanvasTextAlign, style = '700'): void {
    g.font = `${style} ${size}px ${style === 'italic' ? 'Georgia, serif' : 'system-ui, sans-serif'}`;
    g.textAlign = align;
    g.fillStyle = ink;
    g.fillText(text, x, y, room);
  }
  private zone(g: CanvasRenderingContext2D, id: string, label: string, b: Box, go: () => void): void {
    this.zones.push({ id, label, ...b, go });
    if (id !== this.picked) return;
    g.strokeStyle = '#e08a10';
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 7);
    g.stroke();
  }
}
