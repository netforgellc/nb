/**
 * Debrief / game-over screen (SPEC §9).
 *
 * Shown when a run ends hard. Summarises the sortie so a loss reads as a result
 * rather than a dead end. The panel sorts above every HUD element and its scrim
 * hides the debug/objective text beneath it.
 *
 * All content is laid out inside `panelBox`, never against the raw panel edge,
 * so nothing collides with the 48 px frame decoration.
 */

import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { Assets } from '@/core/assets';
import type { WorldLayers } from '@/render/layers';
import type { MissionState } from '@/systems/missions';
import { PANEL_INK, makePanel, panelBox } from './panelTheme';

const PANEL_WIDTH = 640;
const PANEL_HEIGHT = 440;

const BODY_LINE = 22;
const LIST_LINE = 19;

export interface DebriefSummary {
  cause: string;
  kills: number;
  cashEarned: number;
  reputation: number;
  powsRescued: number;
  civilianLosses: number;
  missions: readonly { title: string; outcome: MissionState; reward: number }[];
}

export class DebriefScreen {
  private readonly root = new Container({ label: 'debrief' });
  private readonly heading: Text;
  private readonly body: Text;
  private readonly missionList: Text;
  private readonly footer: Text;

  /** Fired by the FLY AGAIN button; the caller decides how to restart. */
  onRestart: (() => void) | null = null;

  constructor(layers: WorldLayers) {
    layers.hud.sortableChildren = true;
    this.root.zIndex = 10_000;
    this.root.visible = false;
    layers.hud.addChild(this.root);

    const scrim = new Graphics()
      .rect(-4000, -4000, 12000, 12000)
      .fill({ color: 0x000000, alpha: 0.62 });
    this.root.addChild(scrim);

    this.root.addChild(makePanel(Assets.tex('ui.panel'), PANEL_WIDTH, PANEL_HEIGHT));

    const box = panelBox(PANEL_WIDTH, PANEL_HEIGHT);

    this.heading = new Text({
      text: '',
      style: { fill: PANEL_INK.heading, fontFamily: 'monospace', fontSize: 26, fontWeight: 'bold' },
    });
    this.heading.position.set(box.x, box.y);
    this.root.addChild(this.heading);

    this.body = new Text({
      text: '',
      style: {
        fill: PANEL_INK.ink,
        fontFamily: 'monospace',
        fontSize: 15,
        lineHeight: BODY_LINE,
      },
    });
    this.body.position.set(box.x, box.y + 46);
    this.root.addChild(this.body);

    this.missionList = new Text({
      text: '',
      style: {
        fill: PANEL_INK.inkDim,
        fontFamily: 'monospace',
        fontSize: 13,
        lineHeight: LIST_LINE,
        wordWrap: true,
        wordWrapWidth: box.width,
      },
    });
    this.missionList.position.set(box.x, box.y + 46 + BODY_LINE * 5 + 18);
    this.root.addChild(this.missionList);

    this.footer = new Text({
      text: 'progress and upgrades are saved',
      style: { fill: PANEL_INK.accent, fontFamily: 'monospace', fontSize: 13 },
    });
    // Anchored to the bottom of the safe box, not the panel edge.
    this.footer.position.set(box.x, box.y + box.height - 14);
    this.root.addChild(this.footer);

    // Touch users cannot press a reload key, so the restart is a real button.
    const restartWidth = 150;
    const restartArt = new Sprite(Assets.frames('ui.button')[0]);
    restartArt.width = restartWidth;
    restartArt.height = 38;
    restartArt.position.set(box.x + box.width - restartWidth, box.y + box.height - 30);
    restartArt.eventMode = 'static';
    restartArt.cursor = 'pointer';
    restartArt.on('pointertap', () => this.onRestart?.());
    this.root.addChild(restartArt);

    const restartLabel = new Text({
      text: 'FLY AGAIN',
      style: { fill: PANEL_INK.ink, fontFamily: 'monospace', fontSize: 14, fontWeight: 'bold' },
    });
    restartLabel.anchor.set(0.5);
    restartLabel.position.set(
      box.x + box.width - restartWidth / 2,
      box.y + box.height - 30 + 19,
    );
    this.root.addChild(restartLabel);
  }

  get isOpen(): boolean {
    return this.root.visible;
  }

  show(summary: DebriefSummary): void {
    this.heading.text = summary.cause;
    this.body.text = [
      `Kills            ${summary.kills}`,
      `Cash on hand     $${summary.cashEarned}`,
      `Reputation       ${summary.reputation >= 0 ? '+' : ''}${summary.reputation}`,
      `POWs rescued     ${summary.powsRescued}`,
      `Civilian losses  ${summary.civilianLosses}`,
    ].join('\n');

    if (summary.missions.length === 0) {
      this.missionList.text = 'No contracts attempted this session.';
    } else {
      const lines = summary.missions.slice(-5).map((entry) =>
        entry.outcome === 'complete'
          ? `[done]   ${entry.title}  +$${entry.reward}`
          : `[failed] ${entry.title}`,
      );
      this.missionList.text = `Contracts\n${lines.join('\n')}`;
    }

    this.root.visible = true;
  }

  hide(): void {
    this.root.visible = false;
  }

  /**
   * Centres the panel, scaling down uniformly on small viewports so the frame
   * never runs off screen.
   */
  layout(screenWidth: number, screenHeight: number): void {
    const scale = Math.min(
      1,
      (screenWidth - 32) / PANEL_WIDTH,
      (screenHeight - 32) / PANEL_HEIGHT,
    );
    this.root.scale.set(scale);
    this.root.position.set(
      Math.round((screenWidth - PANEL_WIDTH * scale) / 2),
      Math.round((screenHeight - PANEL_HEIGHT * scale) / 2),
    );
  }
}
