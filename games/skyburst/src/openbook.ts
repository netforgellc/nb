// A book lying open in your hands. You press what is printed on it: page corners, the cross, and whatever a book adds.
import { Held, type Box } from './paper';

export type Pen = CanvasRenderingContext2D;
export interface BookHooks {
  close(): void;
  /** Something was pressed. */
  click(ok: boolean): void;
}
interface Zone extends Box {
  id: string;
  label: string;
  go(): void;
}
/** Height of the tabs above the pages, and of the strip with the page corners. */
export const TAB = 46;
const FOOT = 50;
const SHUT = 48;

export abstract class OpenBook extends Held {
  /** The page or pair of pages showing. */
  protected page = 0;
  /** The line at the bottom, when there is something to say. */
  protected message = '';
  private zones: Zone[] = [];
  /** The tab that is part of the page showing. */
  private front: Box = { x: 0, y: 0, w: 0, h: 0 };
  /** The button chosen with keys or the mouse. */
  protected picked = '';
  private open = false;
  private box: Box = { x: 0, y: 0, w: 1, h: 1 };
  private drawn = '';
  constructor(
    private touch: boolean,
    protected hooks: BookHooks,
    private name: string,
    private cover: string,
  ) {
    super();
  }
  /** What the page says, for people who can't see it. */
  abstract get words(): string;
  /** Changes whenever the page has to be drawn again. */
  protected abstract look(): string;
  /** The tabs along the top, in this much width. Returns the color of the line along the top of the page. */
  protected abstract tabs(g: Pen, w: number): string;
  /** What is on the pages, in the space between the tabs and the corners. Returns how many times you can turn, plus one. */
  protected abstract print(g: Pen, w: number, h: number, both: boolean, px: number): number;
  /** Room for a book's own buttons between the corners. Returns what is left for the words. */
  protected strip(_g: Pen, room: Box): Box {
    return room;
  }
  protected foot(pages: number): string {
    return `Page ${this.page + 1} of ${pages}`;
  }
  show(): void {
    this.message = this.picked = this.drawn = '';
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
  /** Press a button. Without one, the chosen button, or the next page if none is chosen. */
  press(id = this.picked || 'next'): void {
    const z = this.zones.find((o) => o.id === id);
    if (!z) return;
    this.picked = id;
    this.message = '';
    z.go();
  }
  get chosen(): string {
    return this.zones.find((z) => z.id === (this.picked || 'next'))?.label ?? 'Choose with F and R';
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
    const look = [W, H, this.page, this.message, this.picked, this.look()].join('|');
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
    // Cover, then paper
    g.fillStyle = this.cover;
    g.beginPath();
    g.roundRect(0, TAB - 2, w, h - TAB + 2, 8);
    g.fill();
    g.fillStyle = '#f0dfba';
    g.fillRect(6, TAB + 3, w - 12, h - TAB - 9);
    const line = this.tabs(g, w - SHUT - 16);
    const x = { x: w - SHUT - 6, y: 0, w: SHUT, h: TAB };
    this.tab(g, '✕', x, '#3a2413', false, 20);
    // The line stops at the front tab, so that the tab and the page are one piece of paper
    const { front } = this;
    g.fillStyle = line;
    g.fillRect(6, TAB + 3, front.x - 6, 4);
    g.fillRect(front.x + front.w, TAB + 3, w - 6 - front.x - front.w, 4);
    if (both) {
      const fold = g.createLinearGradient(w / 2 - 34, 0, w / 2 + 34, 0);
      fold.addColorStop(0, '#3a241300');
      fold.addColorStop(0.5, '#3a241360');
      fold.addColorStop(1, '#3a241300');
      g.fillStyle = fold;
      g.fillRect(w / 2 - 34, TAB + 3, 68, h - TAB - 9);
    }
    const pages = this.print(g, w, h - TAB - FOOT, both, px);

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
    const room = this.strip(g, { x: 105, y: y - 2, w: w - 210, h: FOOT - 4 });
    this.text(g, this.message || this.foot(pages), room.x + room.w / 2, y + 30, 14, room.w, this.message ? '#a3211b' : '#6b4a28', 'center');
    this.zone(g, 'close', `Close the ${this.name}`, x, () => this.hooks.close());
    this.printed();
  }
  /** One tab sticking out of the top. The one that is `on` is the same paper as the page and runs into it. */
  protected tab(g: Pen, text: string, at: Box, color: string, on: boolean, size: number): void {
    const top = on ? 0 : 10;
    g.beginPath();
    g.roundRect(at.x, top, at.w, (on ? TAB + 8 : TAB - 2) - top, [9, 9, 0, 0]);
    g.fillStyle = on ? '#f0dfba' : color;
    g.fill();
    if (on) this.front = at;
    else {
      g.fillStyle = '#0006';
      g.fill();
    }
    this.text(g, text, at.x + at.w / 2, on ? 31 : 33, on ? size * 1.06 : size, at.w - 8, on ? '#3a2413' : '#fff6e0c8', 'center', on ? '800' : '600');
  }
  protected text(g: Pen, text: string, x: number, y: number, size: number, room: number, ink: string, align: CanvasTextAlign, style = '700'): void {
    g.font = `${style} ${size}px ${style === 'italic' ? 'Georgia, serif' : 'system-ui, sans-serif'}`;
    g.textAlign = align;
    g.fillStyle = ink;
    g.fillText(text, x, y, room);
  }
  /** Something you can press. */
  protected zone(g: Pen, id: string, label: string, b: Box, go: () => void): void {
    this.zones.push({ id, label, ...b, go });
    if (id !== this.picked) return;
    g.strokeStyle = '#e08a10';
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 7);
    g.stroke();
  }
}
