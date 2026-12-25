/**
 * Title, pause, and seed-entry screens (SPEC §9).
 */

import { Container, Sprite, Text } from 'pixi.js';
import { Assets } from '@/core/assets';
import type { WorldLayers } from '@/render/layers';
import { PANEL_INK, makePanel, panelBox } from './panelTheme';

const GOLD = 0xf3bf42;

interface MenuButton {
  root: Container;
  label: string;
  action: () => void;
}

export class TitleScreen {
  private readonly root = new Container({ label: 'title' });
  private readonly pauseRoot = new Container({ label: 'pause' });
  private readonly seedField: Text;
  private seedBuffer = '';
  private buttons: MenuButton[] = [];
  private pauseButtons: MenuButton[] = [];
  onStart: ((seed: number | null) => void) | null = null;
  onResume: (() => void) | null = null;
  onQuit: (() => void) | null = null;

  constructor(layers: WorldLayers) {
    layers.hud.addChild(this.root, this.pauseRoot);
    this.root.zIndex = 9000;
    this.pauseRoot.zIndex = 9000;
    this.pauseRoot.visible = false;

    const bg = new Sprite(Assets.tex('ui.titleBg'));
    bg.width = 1280;
    bg.height = 800;
    this.root.addChild(bg);

    const logo = new Sprite(Assets.tex('ui.logo'));
    logo.anchor.set(0.5, 0);
    logo.position.set(640, 70);
    logo.width = 620;
    logo.height = 210;
    this.root.addChild(logo);

    this.seedField = new Text({
      text: 'SEED  AUTO',
      style: { fill: GOLD, fontFamily: 'monospace', fontSize: 16 },
    });
    this.seedField.anchor.set(0.5);
    this.seedField.position.set(640, 430);
    this.root.addChild(this.seedField);

    this.buttons = [
      this.makeButton(this.root, 640, 490, 'FLY', () => this.onStart?.(this.parseSeed())),
      this.makeButton(this.root, 640, 560, 'TYPE A SEED THEN FLY', () => this.onStart?.(this.parseSeed())),
    ];

    const pauseWidth = 440;
    const pauseHeight = 300;
    const pauseX = (1280 - pauseWidth) / 2;
    const pauseY = 250;
    const pausePanel = makePanel(Assets.tex('ui.panel'), pauseWidth, pauseHeight);
    pausePanel.position.set(pauseX, pauseY);
    this.pauseRoot.addChild(pausePanel);

    const pauseBox = panelBox(pauseWidth, pauseHeight);
    const pauseCentreX = pauseX + pauseWidth / 2;
    const pauseTop = pauseY + pauseBox.y;

    const paused = new Text({
      text: 'PAUSED',
      // Dark ink: the plate is light tan, so PAPER white read at only 2:1.
      style: { fill: PANEL_INK.ink, fontFamily: 'monospace', fontSize: 28, fontWeight: 'bold' },
    });
    paused.anchor.set(0.5, 0);
    paused.position.set(pauseCentreX, pauseTop);
    this.pauseRoot.addChild(paused);

    this.pauseButtons = [
      this.makeButton(this.pauseRoot, pauseCentreX, pauseTop + 78, 'RESUME', () => this.onResume?.()),
      this.makeButton(this.pauseRoot, pauseCentreX, pauseTop + 146, 'QUIT TO TITLE', () => this.onQuit?.()),
    ];
  }

  get isOpen(): boolean {
    return this.root.visible;
  }

  get isPaused(): boolean {
    return this.pauseRoot.visible;
  }

  showTitle(): void {
    this.root.visible = true;
    this.pauseRoot.visible = false;
  }

  hideTitle(): void {
    this.root.visible = false;
  }

  showPause(): void {
    this.pauseRoot.visible = true;
  }

  hidePause(): void {
    this.pauseRoot.visible = false;
  }

  typeSeed(character: string): void {
    if (!this.root.visible) return;
    if (character === 'Backspace') this.seedBuffer = this.seedBuffer.slice(0, -1);
    else if (/^\d$/.test(character) && this.seedBuffer.length < 10) this.seedBuffer += character;
    this.seedField.text = this.seedBuffer.length > 0 ? `SEED  ${this.seedBuffer}` : 'SEED  AUTO';
  }

  layout(width: number, height: number): void {
    this.root.scale.set(Math.min(width / 1280, height / 800));
    this.root.position.set((width - 1280 * this.root.scale.x) / 2, (height - 800 * this.root.scale.y) / 2);
    void this.buttons;
    void this.pauseButtons;
  }

  private parseSeed(): number | null {
    if (this.seedBuffer.length === 0) return null;
    return Number.parseInt(this.seedBuffer, 10);
  }

  private makeButton(parent: Container, x: number, y: number, label: string, action: () => void): MenuButton {
    const root = new Container();
    const art = new Sprite(Assets.frames('ui.button')[0]);
    art.anchor.set(0.5);
    art.width = 280;
    art.height = 52;
    art.eventMode = 'static';
    art.cursor = 'pointer';
    art.on('pointertap', action);
    const text = new Text({
      text: label,
      style: { fill: PANEL_INK.ink, fontFamily: 'monospace', fontSize: 16, fontWeight: 'bold' },
    });
    text.anchor.set(0.5);
    root.addChild(art, text);
    root.position.set(x, y);
    parent.addChild(root);
    return { root, label, action };
  }
}
