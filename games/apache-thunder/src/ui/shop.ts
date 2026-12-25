/**
 * Upgrade shop (SPEC §7.2, §9). Opens while grounded on the base pad.
 *
 * Category tabs across the top, one row per upgrade with tier pips and a buy
 * button. Purchases go straight through `Economy`, which persists immediately;
 * the caller re-applies derived stats on undock (SPEC §7.2 "apply on undock").
 *
 * Layout is driven entirely by `panelBox`, so no label or button can land on the
 * panel's 48 px frame decoration. Active tabs are marked with a teal underline
 * rather than by dimming the inactive ones, which previously forced an
 * unreadable 2.3:1 ink.
 */

import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { Assets, type TextureId } from '@/core/assets';
import type { WorldLayers } from '@/render/layers';
import type { Economy } from '@/systems/economy';
import {
  SHOP_CATALOG,
  UPGRADE_CATEGORIES,
  maxTier,
  valueAtTier,
  type UpgradeCategory,
  type UpgradeDef,
} from '@/data/upgrades';
import { PANEL_INK, makePanel, panelBox } from './panelTheme';

const PANEL_WIDTH = 780;
const PANEL_HEIGHT = 500;
const ROW_HEIGHT = 62;
const BUY_WIDTH = 150;
const BUY_HEIGHT = 40;

/** Category glyph shown in each row's slot frame. */
const CATEGORY_ICON: Readonly<Record<UpgradeCategory, TextureId>> = {
  airframe: 'ui.iconArmor',
  engine: 'ui.iconFuel',
  chaingun: 'ui.iconChaingun',
  rockets: 'ui.iconRockets',
  missiles: 'ui.iconMissiles',
  systems: 'ui.iconCash',
};

interface Row {
  readonly container: Container;
  readonly def: UpgradeDef;
  readonly value: Text;
  readonly pips: Graphics;
  readonly buyLabel: Text;
  readonly buyBackground: Sprite;
}

interface Tab {
  readonly category: UpgradeCategory;
  readonly text: Text;
  readonly underline: Graphics;
}

export class Shop {
  private readonly root = new Container({ label: 'shop' });
  private readonly rowsHost = new Container();
  private readonly tabs: Tab[] = [];
  private readonly rows: Row[] = [];

  private readonly header: Text;
  private readonly footer: Text;
  private readonly contentWidth: number;

  private category: UpgradeCategory = 'airframe';
  private open = false;

  constructor(
    layers: WorldLayers,
    private readonly economy: Economy,
  ) {
    this.root.visible = false;
    layers.hud.addChild(this.root);

    this.root.addChild(makePanel(Assets.tex('ui.panel'), PANEL_WIDTH, PANEL_HEIGHT));

    const box = panelBox(PANEL_WIDTH, PANEL_HEIGHT);
    this.contentWidth = box.width;

    this.header = new Text({
      text: 'UPGRADE SHOP',
      style: { fill: PANEL_INK.ink, fontFamily: 'monospace', fontSize: 22, fontWeight: 'bold' },
    });
    this.header.position.set(box.x, box.y);
    this.root.addChild(this.header);

    // Explicit close: touch users have no ESC/B key.
    const closeWidth = 96;
    const closeArt = new Sprite(Assets.frames('ui.button')[0]);
    closeArt.width = closeWidth;
    closeArt.height = 34;
    closeArt.position.set(box.x + box.width - closeWidth, box.y - 4);
    closeArt.eventMode = 'static';
    closeArt.cursor = 'pointer';
    closeArt.on('pointertap', () => this.hide());
    this.root.addChild(closeArt);

    const closeLabel = new Text({
      text: 'CLOSE',
      style: { fill: PANEL_INK.ink, fontFamily: 'monospace', fontSize: 13, fontWeight: 'bold' },
    });
    closeLabel.anchor.set(0.5);
    closeLabel.position.set(box.x + box.width - closeWidth / 2, box.y + 13);
    this.root.addChild(closeLabel);

    this.buildTabs(box.x, box.y + 38);

    this.rowsHost.position.set(box.x, box.y + 76);
    this.root.addChild(this.rowsHost);
    this.buildRows();

    this.footer = new Text({
      text: 'click a tab to browse - click a price to buy - B or ESC to close - lift off to apply',
      style: { fill: PANEL_INK.accent, fontFamily: 'monospace', fontSize: 12 },
    });
    this.footer.position.set(box.x, box.y + box.height - 13);
    this.root.addChild(this.footer);

    this.selectCategory('airframe');
  }

  get isOpen(): boolean {
    return this.open;
  }

  private buildTabs(originX: number, originY: number): void {
    let x = originX;
    for (const category of UPGRADE_CATEGORIES) {
      const text = new Text({
        text: category.toUpperCase(),
        style: { fill: PANEL_INK.inkDim, fontFamily: 'monospace', fontSize: 13 },
      });
      text.position.set(x, originY);
      text.eventMode = 'static';
      text.cursor = 'pointer';
      text.on('pointertap', () => this.selectCategory(category));
      this.root.addChild(text);

      // Active state is an underline, so every label stays fully readable.
      const underline = new Graphics()
        .rect(x, originY + 17, text.width, 2)
        .fill(PANEL_INK.active);
      underline.visible = false;
      this.root.addChild(underline);

      this.tabs.push({ category, text, underline });
      x += text.width + 20;
    }
  }

  /** One row per catalog entry; visibility is filtered by the active tab. */
  private buildRows(): void {
    const buyX = this.contentWidth - BUY_WIDTH;

    for (const def of SHOP_CATALOG) {
      const container = new Container();

      const slot = new Sprite(Assets.tex('ui.slot'));
      slot.width = 46;
      slot.height = 46;
      slot.position.set(0, 2);
      container.addChild(slot);

      const icon = new Sprite(Assets.tex(CATEGORY_ICON[def.category]));
      icon.width = 28;
      icon.height = 28;
      icon.anchor.set(0.5);
      icon.position.set(23, 25);
      container.addChild(icon);

      const label = new Text({
        text: def.label,
        style: { fill: PANEL_INK.ink, fontFamily: 'monospace', fontSize: 15 },
      });
      label.position.set(60, 0);
      container.addChild(label);

      const value = new Text({
        text: '',
        style: { fill: PANEL_INK.inkMuted, fontFamily: 'monospace', fontSize: 12 },
      });
      value.position.set(60, 20);
      container.addChild(value);

      const pips = new Graphics();
      pips.position.set(60, 40);
      container.addChild(pips);

      const buyBackground = new Sprite(Assets.frames('ui.button')[0]);
      buyBackground.width = BUY_WIDTH;
      buyBackground.height = BUY_HEIGHT;
      buyBackground.position.set(buyX, 4);
      buyBackground.eventMode = 'static';
      buyBackground.cursor = 'pointer';
      buyBackground.on('pointertap', () => this.buy(def));
      container.addChild(buyBackground);

      const buyLabel = new Text({
        text: '',
        style: { fill: PANEL_INK.ink, fontFamily: 'monospace', fontSize: 14, fontWeight: 'bold' },
      });
      buyLabel.anchor.set(0.5);
      buyLabel.position.set(buyX + BUY_WIDTH / 2, 4 + BUY_HEIGHT / 2);
      container.addChild(buyLabel);

      this.rowsHost.addChild(container);
      this.rows.push({ container, def, value, pips, buyLabel, buyBackground });
    }
  }

  private selectCategory(category: UpgradeCategory): void {
    this.category = category;
    for (const tab of this.tabs) {
      const active = tab.category === category;
      tab.text.style.fill = active ? PANEL_INK.ink : PANEL_INK.inkDim;
      tab.text.style.fontWeight = active ? 'bold' : 'normal';
      tab.underline.visible = active;
    }
    this.refresh();
  }

  private buy(def: UpgradeDef): void {
    if (!this.open) return;
    if (this.economy.purchase(def.id)) this.refresh();
  }

  show(): void {
    this.open = true;
    this.root.visible = true;
    this.refresh();
  }

  hide(): void {
    this.open = false;
    this.root.visible = false;
  }

  toggle(): void {
    if (this.open) this.hide();
    else this.show();
  }

  /** Re-lays out visible rows and repaints affordability. */
  refresh(): void {
    let y = 0;

    for (const row of this.rows) {
      const visible = row.def.category === this.category;
      row.container.visible = visible;
      if (!visible) continue;

      row.container.position.set(0, y);
      y += ROW_HEIGHT;

      const tier = this.economy.tierOf(row.def.id);
      const top = maxTier(row.def);
      const current = valueAtTier(row.def, tier);
      const next = tier < top ? valueAtTier(row.def, tier + 1) : null;
      const price = this.economy.priceOf(row.def.id);

      row.value.text =
        next === null
          ? `${row.def.detail}: ${format(row.def, current)} (max)`
          : `${row.def.detail}: ${format(row.def, current)} -> ${format(row.def, next)}`;

      this.drawPips(row.pips, tier, top);

      // Frame 2 is the dark "pressed" art, so text on it must be LIGHT.
      const frames = Assets.frames('ui.button');
      if (price === null) {
        row.buyLabel.text = 'MAXED';
        row.buyLabel.style.fill = PANEL_INK.onDark;
        row.buyBackground.texture = frames[2] ?? row.buyBackground.texture;
      } else {
        const affordable = this.economy.cash >= price;
        row.buyLabel.text = `$${price}`;
        row.buyLabel.style.fill = affordable ? PANEL_INK.ink : PANEL_INK.redOnDark;
        row.buyBackground.texture = (affordable ? frames[0] : frames[2]) ?? row.buyBackground.texture;
      }
    }

    this.header.text = `UPGRADE SHOP        CASH $${this.economy.cash}`;
  }

  private drawPips(pips: Graphics, tier: number, top: number): void {
    pips.clear();
    for (let i = 0; i < top; i++) {
      pips
        .rect(i * 16, 0, 12, 6)
        .fill({ color: i < tier ? PANEL_INK.active : 0x000000, alpha: i < tier ? 1 : 0.4 });
    }
  }

  /**
   * Centres the panel, scaling it down uniformly when the viewport is too small
   * to hold it. Uniform scale keeps the nine-slice frame undistorted.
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

/** Renders a stat according to its display kind. */
function format(def: UpgradeDef, value: number): string {
  switch (def.format) {
    case 'percent':
      return `${Math.round(value * 100)}%`;
    case 'multiplier':
      return `${value.toFixed(2)}x`;
    case 'inverseRate':
      return `${(1 / value).toFixed(1)}/s`;
    case 'flat':
      return Number.isInteger(value) ? `${value}` : value.toFixed(1);
  }
}
