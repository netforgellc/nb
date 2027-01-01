// How the owner takes it. He is outside, behind the window, and nothing here changes the rules.
import type { Event, Sim } from './sim';

/** calm: polishing the glass. gasp, hair: both hands in it. pray: for the tower. peek: worried. eyes: covered. faint: gone. */
export type Mood = 'calm' | 'gasp' | 'hair' | 'pray' | 'peek' | 'eyes' | 'faint';

export class Owner {
  mood: Mood = 'calm';
  /** Seconds in this mood. */
  time = 0;
  private left = 0;

  /** 0 to 1: how close the bull is to the secret nobody should find. */
  static dread(sim: Sim): number {
    if (sim.secret) return 0;
    const { ladder, fan, belt, gong } = sim.room, at = ladder ? { x: sim.ladder.x, z: ladder.z } : (fan ?? gong ?? belt?.lever ?? (sim.room.carts ? sim.room.counters[2] : undefined));
    if (!at) return 0;
    return Math.max(0, Math.min(1, 1 - (Math.hypot(sim.bull.x - at.x, sim.bull.z - at.z) - 1.3) / 3.4));
  }

  hear(e: Event, sim: Sim): void {
    if (e.type === 'wobble' || e.type === 'ready') this.feel('pray', 2.2);
    else if (e.type === 'ladder' || e.type === 'spin' || e.type === 'lever' || e.type === 'gong' || e.type === 'geyser') this.feel('hair', 3);
    else if (e.type === 'break' && this.mood !== 'pray' && !(this.mood === 'hair' && this.left > 0 && sim.combo <= 40)) this.feel(sim.combo > 40 ? 'hair' : 'gasp', 1.3);
  }
  private feel(m: Mood, seconds: number): void {
    if (this.mood === 'faint') return;
    if (this.mood !== m) this.time = 0;
    this.mood = m;
    this.left = seconds;
  }

  step(sim: Sim, dt: number): void {
    this.time += dt;
    this.left -= dt;
    if (sim.over) { if (this.mood !== 'faint') { this.mood = 'faint'; this.time = 0; } return; }
    if (sim.tower.state !== 'stand') return this.feel('pray', 1);
    // The hint about the secret comes before everything else he feels.
    const dread = Owner.dread(sim);
    if (dread > 0.55) this.feel('eyes', 0.25);
    else if (dread > 0.15 && this.left <= 0.2) this.feel('peek', 0.2);
    else if (this.left <= 0 && this.mood !== 'calm') { this.mood = 'calm'; this.time = 0; }
  }
}
