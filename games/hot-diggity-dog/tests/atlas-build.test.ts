import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { toAtlasKey } from '../tools/atlas-keys';
import { SKINS, SKIN_IDS } from '../src/config/skins';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ATLAS_DIR = path.join(ROOT, 'public', 'atlas');
const TEXTURE_DIR = path.join(ROOT, 'public', 'textures');
const KEYS_FILE = path.join(ROOT, 'src', 'generated', 'atlas-keys.ts');
const MANIFEST_FILE = path.join(ROOT, 'art', 'asset-manifest.json');

interface Sheet {
  frames: Record<string, { frame: { w: number; h: number } }>;
  meta: { image: string; scale: string; size: { w: number; h: number } };
}

interface BuildManifest {
  chips: { sources: string[]; keyPrefix: string };
  standaloneTextures: string[];
  scales: number[];
  atlases: Record<string, { groups: string[] }>;
}

// First-party artifacts: asset-manifest.json is checked in and the sheets are produced by
// tools/build-atlas.ts in this repo, so the shape is an existing invariant. The assertions
// below test the values, which is where regressions actually show up.
const manifest = JSON.parse(readFileSync(MANIFEST_FILE, 'utf8')) as BuildManifest;
const readSheet = (file: string): Sheet => JSON.parse(readFileSync(file, 'utf8')) as Sheet;

describe('toAtlasKey', () => {
  it('derives snake_case keys from kebab-case file names', () => {
    expect(toAtlasKey('ui', 'src/ui/plate-button.svg')).toBe('ui_plate_button');
    expect(toAtlasKey('env', 'src/environment/grass-tile.svg')).toBe('env_grass_tile');
    expect(toAtlasKey('pickup', 'src/pickups/watermelon.svg')).toBe('pickup_watermelon');
  });

  it('strips the @3x master suffix from raster masters', () => {
    expect(toAtlasKey('meta', 'gen/meta/splash@3x.png')).toBe('meta_splash');
  });

  it('handles both path separators', () => {
    expect(toAtlasKey('dog', 'art\\src\\dog\\head-base.svg')).toBe('dog_head_base');
  });

  it('rejects a path with no usable file name', () => {
    expect(() => toAtlasKey('ui', '.svg')).toThrow();
  });
});

/*
 * `npm run build` runs the atlas step first. Run `npm run atlas` before `npm test`
 * if the build output is absent.
 */
const built = existsSync(ATLAS_DIR) && existsSync(KEYS_FILE);

describe.runIf(built)('atlas output', () => {
  const sheetFiles = Object.keys(manifest.atlases).flatMap((name) =>
    manifest.scales.map((scale) => ({
      name,
      scale,
      file: path.join(ATLAS_DIR, `${name}@${scale}x.json`),
    })),
  );
  const baseScaleKeys = (): string[] =>
    sheetFiles
      .filter((sheet) => sheet.scale === 1)
      .flatMap((sheet) => Object.keys(readSheet(sheet.file).frames));

  it('emits a spritesheet per atlas per scale', () => {
    for (const sheet of sheetFiles) expect(existsSync(sheet.file), sheet.file).toBe(true);
  });

  it('declares Pixi-compatible metadata and positively sized frames', () => {
    for (const sheet of sheetFiles) {
      const parsed = readSheet(sheet.file);
      expect(parsed.meta.image).toBe(`${sheet.name}@${sheet.scale}x.png`);
      expect(parsed.meta.scale).toBe(String(sheet.scale));
      expect(parsed.meta.size.w).toBeGreaterThan(0);
      expect(parsed.meta.size.h).toBeGreaterThan(0);
      expect(existsSync(path.join(ATLAS_DIR, parsed.meta.image))).toBe(true);

      const frames = Object.entries(parsed.frames);
      expect(frames.length).toBeGreaterThan(0);
      for (const [key, frame] of frames) {
        expect(frame.frame.w, `${key} width`).toBeGreaterThan(0);
        expect(frame.frame.h, `${key} height`).toBeGreaterThan(0);
      }
    }
  });

  it('scales every frame with the sheet resolution', () => {
    const base = readSheet(path.join(ATLAS_DIR, 'game@1x.json'));
    const doubled = readSheet(path.join(ATLAS_DIR, 'game@2x.json'));
    const sample = 'dog_head_base';
    const baseFrame = base.frames[sample];
    const doubledFrame = doubled.frames[sample];
    expect(baseFrame, sample).toBeDefined();
    expect(doubledFrame, sample).toBeDefined();
    expect(doubledFrame?.frame.w).toBe((baseFrame?.frame.w ?? 0) * 2);
    expect(doubledFrame?.frame.h).toBe((baseFrame?.frame.h ?? 0) * 2);
  });

  it('emits a standalone 24px chip for every power-up', () => {
    for (const source of manifest.chips.sources) {
      const key = toAtlasKey(manifest.chips.keyPrefix, source);
      const file = path.join(TEXTURE_DIR, `${key}@1x.png`);
      expect(existsSync(file), file).toBe(true);
    }
  });

  it('keeps DOM-facing UI art out of the atlas', () => {
    // The HUD is a DOM overlay and CSS cannot slice an atlas frame for 9-slice border-image,
    // so every ui_* and chip_* asset must ship as its own file.
    const packed = baseScaleKeys();
    expect(packed.filter((key) => key.startsWith('ui_'))).toEqual([]);
    expect(packed.filter((key) => key.startsWith('chip_'))).toEqual([]);
    expect(packed.filter((key) => key.startsWith('meta_'))).toEqual([]);
  });

  it('draws every body part in every skin, head included', () => {
    const game = readSheet(path.join(ATLAS_DIR, 'game@1x.json'));
    for (const skinId of SKIN_IDS) {
      for (const part of ['head_base', 'ear_left', 'ear_right', 'paw', 'tail', 'rump']) {
        expect(game.frames).toHaveProperty(`dog_${part}_${skinId}`);
      }
    }
  });

  it('exports a whole-file body strip and menu portrait per skin', () => {
    for (const skinId of SKIN_IDS) {
      for (const key of [SKINS[skinId].stripKey, SKINS[skinId].portraitKey]) {
        for (const scale of manifest.scales) {
          const file = path.join(TEXTURE_DIR, `${key}@${scale}x.png`);
          expect(existsSync(file), file).toBe(true);
        }
      }
    }
  });

  it.each([
    ['env_grass_tile', true],
    ['env_boundary_band', false],
    ...SKIN_IDS.map((id): [string, boolean] => [SKINS[id].stripKey, false]),
  ])('%s repeats without a visible seam', async (key, vertical) => {
    const { data, info } = await sharp(path.join(TEXTURE_DIR, `${key}@1x.png`))
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info;
    const at = (x: number, y: number, c: number): number =>
      data[(y * width + x) * channels + c] ?? 0;
    /** Average colour change stepping from one line of pixels to another. */
    const step = (length: number, a: (i: number, c: number) => number, b: typeof a): number => {
      let total = 0;
      for (let i = 0; i < length; i += 1) {
        for (let c = 0; c < 3; c += 1) total += Math.abs(a(i, c) - b(i, c));
      }
      return total / (length * 3);
    };
    const column = (x: number) => (i: number, c: number) => at(x, i, c);
    const row = (y: number) => (i: number, c: number) => at(i, y, c);

    // Crossing the edge should look like crossing any other pair of neighbouring pixels.
    const inside = (steps: number[]): number => Math.max(...steps) + 1;
    const columns = Array.from({ length: width - 1 }, (_, x) =>
      step(height, column(x), column(x + 1)),
    );
    expect(step(height, column(width - 1), column(0))).toBeLessThanOrEqual(inside(columns));
    if (!vertical) return;
    const rows = Array.from({ length: height - 1 }, (_, y) => step(width, row(y), row(y + 1)));
    expect(step(width, row(height - 1), row(0))).toBeLessThanOrEqual(inside(rows));
  });

  it('keeps frame keys unique across atlases', () => {
    const frameKeys = baseScaleKeys();
    expect(new Set(frameKeys).size, 'duplicate frame keys across atlases').toBe(frameKeys.length);
  });

  it('exports every packed frame as a generated key', () => {
    const generated = readFileSync(KEYS_FILE, 'utf8');
    for (const key of baseScaleKeys()) {
      expect(generated, `${key} missing from generated keys`).toContain(`"${key}"`);
    }
  });

  it('never packs a seamless or fullscreen texture into an atlas', () => {
    const frameKeys = new Set(
      sheetFiles.flatMap((sheet) => Object.keys(readSheet(sheet.file).frames)),
    );
    for (const texture of manifest.standaloneTextures) {
      const prefix = texture.includes('/environment/') ? 'env' : 'dog';
      expect(frameKeys.has(toAtlasKey(prefix, texture)), texture).toBe(false);
    }
  });
});
