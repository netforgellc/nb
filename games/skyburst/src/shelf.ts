// The player's saved fireworks and discoveries. They stay on this device.
import { cleanPiece, type Piece } from './pieces';
import type { Known } from './recipe';

export const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
};
export const write = (key: string, value: unknown): boolean => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // private browsing or full storage: it still works until the page closes
  }
};
export const MOST = 40;
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export class Shelf {
  mine: Piece[];
  found: Set<Known>;
  constructor() {
    const list = read('skyburst-shells');
    this.mine = (Array.isArray(list) ? list : []).slice(0, MOST).flatMap((r) => cleanPiece(r) ?? []);
    const found = read('skyburst-found');
    this.found = new Set(Array.isArray(found) ? found : []);
  }
  /** Add a shell, or replace the one with the same id. Returns false when the shelf is full. */
  save(r: Piece): boolean {
    const i = this.mine.findIndex((m) => m.id === r.id);
    if (i < 0 && this.mine.length >= MOST) return false;
    if (i < 0) this.mine.push(structuredClone(r));
    else this.mine[i] = structuredClone(r);
    write('skyburst-shells', this.mine);
    return true;
  }
  remove(id: string): void {
    this.mine = this.mine.filter((m) => m.id !== id);
    write('skyburst-shells', this.mine);
  }
  /** Note what a launch showed. Returns the effects seen for the first time. */
  discover(list: Known[]): Known[] {
    const fresh = list.filter((k) => !this.found.has(k));
    for (const k of fresh) this.found.add(k);
    if (fresh.length) write('skyburst-found', [...this.found]);
    return fresh;
  }
}
