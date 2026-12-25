/**
 * Mission tracker card (SPEC §9).
 *
 * Replaces the old single-line objective text, which had two problems: it had
 * no backing, so it washed out over pale sand and bright water, and completion
 * was a bare `2/3` buried mid-sentence.
 *
 * Progress is drawn as a bar. Discrete objectives (3 POWs, 3 convoy trucks) get
 * one cell per unit, so what is left to do is countable at a glance; timed holds
 * get a continuous fill, because 45 cells would read as noise. Proximity drives
 * the card's emphasis — inside the accept radius it brightens and gains a gold
 * edge, so arriving at an objective is unmistakable without reading text.
 */

import { Container, Graphics, Text } from 'pixi.js';
import type { MissionStatus } from '@/systems/missions';
import { HUD_INK } from './panelTheme';

const WIDTH = 336;
const PAD = 12;
const BAR_HEIGHT = 16;
/** Rendered world units per displayed metre. */
const UNITS_PER_METRE = 32;
/** Above this count, per-unit cells stop being countable; use a smooth fill. */
const MAX_CELLS = 12;

const STATE_LABEL: Record<MissionStatus['state'], string> = {
  offered: 'OFFERED',
  active: 'ACTIVE',
  complete: 'COMPLETE',
  failed: 'FAILED',
};

export class MissionTracker {
  private readonly root = new Container({ label: 'missionTracker' });
  private readonly backing = new Graphics();
  private readonly bar = new Graphics();

  private readonly title: Text;
  private readonly chip: Text;
  private readonly objective: Text;
  private readonly count: Text;
  private readonly footer: Text;

  /** Last applied ink per text, so style writes stay off the per-frame path. */
  private chipInk = 0;
  private footerInk = 0;

  /**
   * Nests under the caller's container rather than the HUD layer directly, so
   * hiding the HUD (title screen, pause) hides the card with it.
   */
  constructor(parent: Container) {
    this.root.visible = false;
    parent.addChild(this.root);
    this.root.addChild(this.backing);

    this.title = new Text({
      text: '',
      style: { fill: HUD_INK.gold, fontFamily: 'monospace', fontSize: 15, fontWeight: 'bold' },
    });

    // Right-aligned against the card edge, so a longer title never collides.
    this.chip = new Text({
      text: '',
      style: { fill: HUD_INK.teal, fontFamily: 'monospace', fontSize: 11, fontWeight: 'bold' },
    });
    this.chip.anchor.set(1, 0);

    this.objective = new Text({
      text: '',
      style: {
        fill: HUD_INK.paper,
        fontFamily: 'monospace',
        fontSize: 12,
        wordWrap: true,
        wordWrapWidth: WIDTH - PAD * 2,
      },
    });

    // Stroked rather than switched between light/dark ink: the label sits at the
    // bar's midpoint, which may be over fill or over track depending on
    // progress, and an outline is legible on both without guessing.
    this.count = new Text({
      text: '',
      style: {
        fill: HUD_INK.paper,
        fontFamily: 'monospace',
        fontSize: 11,
        fontWeight: 'bold',
        stroke: { color: 0x000000, width: 3 },
      },
    });
    this.count.anchor.set(0.5);

    this.footer = new Text({
      text: '',
      style: { fill: HUD_INK.teal, fontFamily: 'monospace', fontSize: 11 },
    });

    this.root.addChild(this.title, this.chip, this.objective, this.bar, this.count, this.footer);
  }

  /** Positions the card's top-left corner. */
  place(x: number, y: number): void {
    this.root.position.set(x, y);
  }

  update(status: MissionStatus | null): void {
    this.root.visible = status !== null;
    if (!status) return;

    const failed = status.state === 'failed';
    const complete = status.state === 'complete';
    const accent = failed ? HUD_INK.red : complete ? HUD_INK.teal : HUD_INK.gold;
    // Two separate ideas, previously conflated. `atObjective` is the proximity
    // nudge and only applies to a live contract. `prominent` is "this card
    // matters right now", which a resolved outcome also does — otherwise
    // COMPLETE/FAILED would render dimmer than the mission it replaced.
    const atObjective = status.near && !failed && !complete;
    const prominent = atObjective || failed || complete;

    this.title.text = status.title;
    this.title.position.set(PAD, PAD);

    this.chip.text = STATE_LABEL[status.state];
    this.chip.position.set(WIDTH - PAD, PAD + 3);
    this.setInk('chip', accent);

    this.objective.text = status.objective;
    this.objective.position.set(PAD, PAD + 22);

    const barY = Math.round(this.objective.y + this.objective.height + 8);
    const barWidth = WIDTH - PAD * 2;
    this.drawBar(PAD, barY, barWidth, status, accent);

    this.count.text =
      status.metric === 'seconds'
        ? `${status.progress} / ${status.required}s`
        : `${status.progress} / ${status.required}`;
    this.count.position.set(PAD + barWidth / 2, barY + BAR_HEIGHT / 2 + 1);

    const footerY = barY + BAR_HEIGHT + 7;
    this.footer.text = this.footerText(status);
    this.footer.position.set(PAD, footerY);
    this.setInk('footer', failed ? HUD_INK.red : atObjective ? HUD_INK.gold : HUD_INK.teal);

    this.drawBacking(Math.round(footerY + this.footer.height + PAD), accent, prominent);
  }

  private footerText(status: MissionStatus): string {
    if (status.state === 'failed') return `FAILED - ${status.failReason}`;
    if (status.state === 'complete') return 'OBJECTIVE COMPLETE';

    const metres = Math.round(status.distance / UNITS_PER_METRE);
    const where = status.near ? 'AT OBJECTIVE' : `${metres}m TO OBJECTIVE`;
    const accept = status.state === 'offered' && !status.near ? '  FLY CLOSER TO ACCEPT' : '';
    const timer = status.timeRemaining > 0 ? `  T-${Math.ceil(status.timeRemaining)}s` : '';
    return `${where}${accept}${timer}`;
  }

  /**
   * Scrim plus edge. The left accent strip is what makes the card readable as
   * "mine" at a glance in peripheral vision, and it widens on approach.
   */
  private drawBacking(height: number, accent: number, prominent: boolean): void {
    const g = this.backing;
    g.clear();
    g.roundRect(0, 0, WIDTH, height, 4)
      .fill({ color: HUD_INK.scrim, alpha: prominent ? 0.86 : 0.62 })
      .stroke({ color: accent, width: prominent ? 2 : 1, alpha: prominent ? 0.95 : 0.5 });
    g.roundRect(0, 0, prominent ? 5 : 3, height, 2).fill({ color: accent, alpha: prominent ? 1 : 0.6 });
  }

  /**
   * Discrete tallies become one cell per objective; anything longer, or a timed
   * hold, becomes a single continuous fill.
   */
  private drawBar(x: number, y: number, width: number, status: MissionStatus, accent: number): void {
    const g = this.bar;
    g.clear();
    g.roundRect(x, y, width, BAR_HEIGHT, 3)
      .fill({ color: 0x000000, alpha: 0.55 })
      .stroke({ color: accent, width: 1, alpha: 0.45 });

    const cells =
      status.metric === 'count' && status.required >= 1 && status.required <= MAX_CELLS
        ? status.required
        : 0;

    if (cells === 0) {
      const fillWidth = (width - 2) * status.fraction;
      if (fillWidth > 0.5) {
        g.roundRect(x + 1, y + 1, fillWidth, BAR_HEIGHT - 2, 2).fill({ color: accent, alpha: 0.95 });
      }
      return;
    }

    const gap = cells > 1 ? 3 : 0;
    const cellWidth = (width - 2 - gap * (cells - 1)) / cells;
    const lit = Math.min(cells, Math.round(status.progress));
    for (let i = 0; i < cells; i++) {
      const cx = x + 1 + i * (cellWidth + gap);
      g.roundRect(cx, y + 1, cellWidth, BAR_HEIGHT - 2, 2).fill({
        color: accent,
        // Unlit cells stay faintly tinted so the remaining count is still legible.
        alpha: i < lit ? 0.95 : 0.14,
      });
    }
  }

  /** Assigns a text fill only when it actually changed; style writes are costly. */
  private setInk(target: 'chip' | 'footer', color: number): void {
    if (target === 'chip') {
      if (this.chipInk === color) return;
      this.chipInk = color;
      this.chip.style.fill = color;
      return;
    }
    if (this.footerInk === color) return;
    this.footerInk = color;
    this.footer.style.fill = color;
  }
}
