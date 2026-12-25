/**
 * Hot Diggity Dog — art pipeline.
 *
 * SVG masters (art/src) and cleaned raster masters (art/gen) become:
 *   public/atlas/<name>@<scale>x.{png,json}   packed Pixi spritesheets
 *   public/textures/<key>@<scale>x.png        standalone (tiling / fullscreen / meta)
 *   src/generated/atlas-keys.ts               compile-time key union
 *
 * Assets are discovered from the group directories declared in art/asset-manifest.json,
 * so dropping a file into art/src/<group>/ is enough to ship it. Output is deterministic:
 * inputs are sorted by key before packing.
 */

import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { MaxRectsPacker, type IRectangle } from 'maxrects-packer';
import sharp from 'sharp';
import type { OverlayOptions } from 'sharp';
import { toAtlasKey } from './atlas-keys';
import {
  EAR_ANCHOR,
  EAR_JOINT,
  EAR_SCALE,
  EAR_SPLAY,
  EYE_OFFSET_Y,
  EYE_SPAN_RATIO,
  HEAD_ART_SIZE,
  HEAD_PIVOT,
} from '../src/render/headRig';

const ART_DIR = fileURLToPath(new URL('../art/', import.meta.url));
const MANIFEST_PATH = path.join(ART_DIR, 'asset-manifest.json');
const SKINS_PATH = path.join(ART_DIR, 'skins.json');
const DOG_DIR = path.join(ART_DIR, 'src', 'dog');

/** Dog parts redrawn once per skin. The body itself is a hand-drawn `strip-<skin>.svg`. */
const SKIN_PARTS = ['head-base', 'ear-left', 'ear-right', 'paw', 'tail', 'rump'];
const PORTRAIT_SIZE = 160;

interface GroupConfig {
  dir: string;
  keyPrefix: string;
}

interface Manifest {
  schemaVersion: number;
  groups: Record<string, GroupConfig>;
  rasterGroups: Record<string, GroupConfig>;
  scales: number[];
  packing: { padding: number; maxSize: number; powerOfTwo: boolean; allowRotation: boolean };
  atlases: Record<string, { groups: string[] }>;
  standaloneGroups: string[];
  standaloneTextures: string[];
  standaloneCopies: { path: string; keyPrefix: string }[];
  exclude: string[];
  chips: { size: number; keyPrefix: string; sources: string[] };
  fonts: { dir: string; textBearingAssets: string[] };
  output: { atlasDir: string; textureDir: string; generatedKeys: string };
}

/** One renderable asset, before rasterization. */
interface AssetSource {
  key: string;
  /** Absolute path to the SVG or @3x PNG master. */
  file: string;
  kind: 'svg' | 'raster';
  /** Rendered square size in CSS px, for chips only. */
  chipSize?: number;
}

interface RenderedAsset {
  key: string;
  width: number;
  height: number;
  png: Buffer;
}

interface PixiFrame {
  frame: { x: number; y: number; w: number; h: number };
  rotated: boolean;
  trimmed: boolean;
  spriteSourceSize: { x: number; y: number; w: number; h: number };
  sourceSize: { w: number; h: number };
}

/** Measured opaque bounds of a frame, in @1x art pixels. */
interface ArtMetric {
  width: number;
  height: number;
  centreOffsetX: number;
  centreOffsetY: number;
}

/** Packer rect carrying its rendered asset through packing. */
interface PackedRect extends IRectangle {
  data: { asset: RenderedAsset };
}

const artPath = (relative: string): string => path.resolve(ART_DIR, relative);

async function listFiles(dir: string, extension: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(extension))
    .map((entry) => path.join(dir, entry.name))
    .sort();
}

/** Rasterize an SVG master at a scale multiplier. */
function renderSvg(svg: string, scale: number, fontDirs: string[]): RenderedAsset['png'] {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'zoom', value: scale },
    font: { fontDirs, loadSystemFonts: true },
    background: 'rgba(0,0,0,0)',
  });
  return resvg.render().asPng();
}

/** Rasterize an SVG into a centered square chip of `size * scale` px. */
async function renderChip(
  svg: string,
  size: number,
  scale: number,
  fontDirs: string[],
): Promise<Buffer> {
  const target = Math.round(size * scale);
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: target },
    font: { fontDirs, loadSystemFonts: true },
    background: 'rgba(0,0,0,0)',
  });
  const rendered = resvg.render().asPng();
  return sharp(rendered)
    .resize(target, target, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

/** Downscale an @3x raster master to the requested scale. */
async function renderRaster(file: string, scale: number): Promise<Buffer> {
  const image = sharp(file);
  const meta = await image.metadata();
  if (!meta.width || !meta.height) throw new Error(`Unreadable raster master: ${file}`);
  const width = Math.round((meta.width / 3) * scale);
  const height = Math.round((meta.height / 3) * scale);
  return image.resize(width, height, { fit: 'fill' }).png({ compressionLevel: 9 }).toBuffer();
}

async function measure(png: Buffer): Promise<{ width: number; height: number }> {
  const meta = await sharp(png).metadata();
  if (!meta.width || !meta.height) throw new Error('Rendered asset has no dimensions');
  return { width: meta.width, height: meta.height };
}

/**
 * Opaque content bounds inside a frame, in @1x art pixels.
 *
 * Art carries transparent padding — glow room, drop-shadow bleed, rig headroom — so scaling a
 * whole frame to a world size makes the drawn subject smaller than intended. Views scale by
 * these measured bounds instead of by the frame box, and anchor to the content centre.
 */
async function measureContent(png: Buffer, width: number, height: number): Promise<ArtMetric> {
  try {
    const trimmed = await sharp(png).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true });
    const left = Math.abs(trimmed.info.trimOffsetLeft ?? 0);
    const top = Math.abs(trimmed.info.trimOffsetTop ?? 0);
    return {
      width: trimmed.info.width,
      height: trimmed.info.height,
      centreOffsetX: Number((left + trimmed.info.width / 2 - width / 2).toFixed(2)),
      centreOffsetY: Number((top + trimmed.info.height / 2 - height / 2).toFixed(2)),
    };
  } catch {
    // Fully transparent or single-colour frames cannot be trimmed; the box is the content.
    return { width, height, centreOffsetX: 0, centreOffsetY: 0 };
  }
}

async function renderAsset(
  source: AssetSource,
  scale: number,
  fontDirs: string[],
): Promise<RenderedAsset> {
  let png: Buffer;
  if (source.kind === 'raster') {
    png = await renderRaster(source.file, scale);
  } else {
    const svg = await readFile(source.file, 'utf8');
    png =
      source.chipSize === undefined
        ? renderSvg(svg, scale, fontDirs)
        : await renderChip(svg, source.chipSize, scale, fontDirs);
  }
  const { width, height } = await measure(png);
  return { key: source.key, width, height, png };
}

interface SkinSource {
  bodyTint: string;
  headTint: string;
}

async function readSkins(): Promise<[string, SkinSource][]> {
  // Checked-in first-party JSON: its shape is maintained beside this build script.
  const skins = JSON.parse(await readFile(SKINS_PATH, 'utf8')) as Record<string, SkinSource>;
  return Object.entries(skins);
}

/**
 * Swap the masters' fur and sausage colours for a skin's.
 *
 * Recolouring the source keeps outlines and noses their own colour; a runtime tint would
 * multiply everything and turn green or blue skins muddy.
 */
function recolour(svg: string, skin: SkinSource): string {
  const swaps: Record<string, string> = {
    '#B96737': skin.headTint,
    '#D98F5C': mixHex(skin.headTint, '#ffffff', 0.3),
    '#8F4B26': mixHex(skin.headTint, '#000000', 0.24),
    '#C1440E': skin.bodyTint,
    '#E86A33': mixHex(skin.bodyTint, '#ffffff', 0.24),
    '#F2834F': mixHex(skin.bodyTint, '#ffffff', 0.32),
    '#8A2F08': mixHex(skin.bodyTint, '#000000', 0.3),
  };
  // One pass, so a colour that was just swapped in is never swapped again.
  return svg.replace(/#[0-9A-F]{6}/g, (hex) => swaps[hex] ?? hex);
}

async function renderSkinParts(scale: number, fontDirs: string[]): Promise<RenderedAsset[]> {
  const rendered: RenderedAsset[] = [];
  for (const part of SKIN_PARTS) {
    const file = path.join(DOG_DIR, `${part}.svg`);
    const source = await readFile(file, 'utf8');
    for (const [skinId, skin] of await readSkins()) {
      const png = renderSvg(recolour(source, skin), scale, fontDirs);
      const { width, height } = await measure(png);
      rendered.push({ key: `${toAtlasKey('dog', file)}_${skinId}`, width, height, png });
    }
  }
  return rendered;
}

/** The head assembled as the game draws it, facing right, for menus that cannot run the rig. */
async function renderPortrait(
  skin: SkinSource,
  scale: number,
  fontDirs: string[],
): Promise<Buffer> {
  // Parts go in as finished images, because separate SVGs reuse the same gradient ids.
  const part = async (name: string): Promise<string> => {
    const svg = recolour(await readFile(path.join(DOG_DIR, `${name}.svg`), 'utf8'), skin);
    return `data:image/png;base64,${renderSvg(svg, scale * 2, fontDirs).toString('base64')}`;
  };
  const ear = async (name: string, side: -1 | 1): Promise<string> => {
    const degrees = (-side * EAR_SPLAY * 180) / Math.PI;
    return (
      `<g transform="translate(${side * EAR_JOINT.x} ${EAR_JOINT.y}) rotate(${degrees}) scale(${EAR_SCALE})">` +
      `<image href="${await part(name)}" x="${-64 * EAR_ANCHOR.x}" y="${-96 * EAR_ANCHOR.y}" width="64" height="96"/></g>`
    );
  };
  // The eye icon's drawing fills 26 of its 32 px; the skull is 72 px wide.
  const eyes = ((72 * EYE_SPAN_RATIO) / 26) * 32;
  const half = PORTRAIT_SIZE / 2;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PORTRAIT_SIZE}" height="${PORTRAIT_SIZE}">` +
    `<g transform="translate(${half - 14} ${half}) rotate(-90)">` +
    `<image href="${await part('head-base')}" x="${-HEAD_PIVOT.x}" y="${-HEAD_PIVOT.y}" width="${HEAD_ART_SIZE}" height="${HEAD_ART_SIZE}"/>` +
    (await ear('ear-left', -1)) +
    (await ear('ear-right', 1)) +
    `<image href="${await part('eyes-neutral')}" x="${-eyes / 2}" y="${EYE_OFFSET_Y - eyes / 2}" width="${eyes}" height="${eyes}"/>` +
    `</g></svg>`;
  return renderSvg(svg, scale, fontDirs);
}

function mixHex(from: string, to: string, amount: number): string {
  const mixed = [0, 1, 2].map((index) => {
    const offset = 1 + index * 2;
    const start = Number.parseInt(from.slice(offset, offset + 2), 16);
    const end = Number.parseInt(to.slice(offset, offset + 2), 16);
    return Math.round(start + (end - start) * amount)
      .toString(16)
      .padStart(2, '0');
  });
  return `#${mixed.join('')}`.toUpperCase();
}

/** Pack rendered assets into a single-page sheet and emit Pixi spritesheet JSON. */
async function packAtlas(
  name: string,
  assets: RenderedAsset[],
  scale: number,
  manifest: Manifest,
  atlasDir: string,
): Promise<{ width: number; height: number }> {
  const { padding, maxSize, powerOfTwo, allowRotation } = manifest.packing;
  const packer = new MaxRectsPacker<PackedRect>(maxSize, maxSize, padding, {
    smart: true,
    pot: powerOfTwo,
    square: false,
    allowRotation,
    border: padding,
  });

  for (const asset of assets) {
    packer.add(asset.width, asset.height, { asset });
  }

  if (packer.bins.length !== 1) {
    throw new Error(
      `Atlas "${name}@${scale}x" needs ${packer.bins.length} pages at maxSize ${maxSize}. ` +
        `Split the atlas in art/asset-manifest.json or move large assets to standaloneTextures.`,
    );
  }

  const bin = packer.bins[0];
  if (!bin) throw new Error(`Packer produced no bin for "${name}@${scale}x"`);

  const imageName = `${name}@${scale}x.png`;
  const frames: Record<string, PixiFrame> = {};
  const composites: OverlayOptions[] = [];

  for (const rect of bin.rects) {
    const { asset } = rect.data;
    frames[asset.key] = {
      frame: { x: rect.x, y: rect.y, w: asset.width, h: asset.height },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: asset.width, h: asset.height },
      sourceSize: { w: asset.width, h: asset.height },
    };
    composites.push({ input: asset.png, left: rect.x, top: rect.y });
  }

  await sharp({
    create: {
      width: bin.width,
      height: bin.height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(path.join(atlasDir, imageName));

  const sheet = {
    frames: Object.fromEntries(Object.entries(frames).sort(([a], [b]) => a.localeCompare(b))),
    animations: {},
    meta: {
      app: 'hot-diggity-dog/build-atlas',
      version: '1.0',
      image: imageName,
      format: 'RGBA8888',
      size: { w: bin.width, h: bin.height },
      scale: String(scale),
    },
  };

  await writeFile(
    path.join(atlasDir, `${name}@${scale}x.json`),
    `${JSON.stringify(sheet, null, 2)}\n`,
    'utf8',
  );

  return { width: bin.width, height: bin.height };
}

async function main(): Promise<void> {
  const manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8')) as Manifest;
  if (manifest.schemaVersion !== 2) {
    throw new Error(`Expected asset-manifest schemaVersion 2, got ${manifest.schemaVersion}`);
  }

  const atlasDir = artPath(manifest.output.atlasDir);
  const textureDir = artPath(manifest.output.textureDir);
  const keysFile = artPath(manifest.output.generatedKeys);

  // `--if-missing` keeps `npm run dev` cheap: the generated modules are gitignored build
  // output, so a fresh clone needs one build, and later runs should not pay for it again.
  if (process.argv.includes('--if-missing') && existsSync(atlasDir) && existsSync(keysFile)) {
    console.info('Atlas output present — skipping build (drop --if-missing to force).');
    return;
  }

  const fontDir = artPath(manifest.fonts.dir);
  const fontDirs = existsSync(fontDir) ? [fontDir] : [];
  if (fontDirs.length === 0) {
    console.warn(
      `! No font directory at ${path.relative(process.cwd(), fontDir)} — text-bearing assets ` +
        `(${manifest.fonts.textBearingAssets.join(', ')}) will rasterize with fallback faces. ` +
        `See ART.md ART-P1.`,
    );
  }

  const excluded = new Set(manifest.exclude.map(artPath));
  const standalonePaths = manifest.standaloneTextures.map(artPath);
  const standaloneSet = new Set(standalonePaths);

  for (const missing of standalonePaths.filter((file) => !existsSync(file))) {
    console.warn(`  (skipped) standalone texture not present: ${path.relative(ART_DIR, missing)}`);
  }

  // Route every discovered asset to an atlas or to standalone output.
  const atlasSources = new Map<string, AssetSource[]>(
    Object.keys(manifest.atlases).map((name) => [name, []]),
  );
  const standaloneSources: AssetSource[] = [];

  const groupToAtlas = new Map<string, string>();
  for (const [atlasName, config] of Object.entries(manifest.atlases)) {
    for (const group of config.groups) groupToAtlas.set(group, atlasName);
  }

  for (const [groupName, group] of Object.entries(manifest.groups)) {
    const files = await listFiles(artPath(group.dir), '.svg');
    for (const file of files) {
      if (excluded.has(file)) continue;
      const source: AssetSource = { key: toAtlasKey(group.keyPrefix, file), file, kind: 'svg' };
      if (standaloneSet.has(file) || manifest.standaloneGroups.includes(groupName)) {
        standaloneSources.push(source);
        continue;
      }
      const atlasName = groupToAtlas.get(groupName);
      if (!atlasName) throw new Error(`Group "${groupName}" is not routed to an atlas`);
      atlasSources.get(atlasName)?.push(source);
    }
  }

  for (const [groupName, group] of Object.entries(manifest.rasterGroups)) {
    const files = await listFiles(artPath(group.dir), '@3x.png');
    for (const file of files) {
      const source: AssetSource = { key: toAtlasKey(group.keyPrefix, file), file, kind: 'raster' };
      if (manifest.standaloneGroups.includes(groupName)) {
        standaloneSources.push(source);
        continue;
      }
      const atlasName = groupToAtlas.get(groupName);
      if (!atlasName) throw new Error(`Raster group "${groupName}" is not routed to an atlas`);
      atlasSources.get(atlasName)?.push(source);
    }
  }

  // Some DOM assets are also gameplay frames; emit a whole-file copy without removing the
  // source from its atlas group.
  for (const copy of manifest.standaloneCopies) {
    const file = artPath(copy.path);
    if (!existsSync(file)) throw new Error(`Standalone copy source missing: ${file}`);
    standaloneSources.push({
      key: toAtlasKey(copy.keyPrefix, file),
      file,
      kind: 'svg',
    });
  }

  // Chips are HUD art, so they ship standalone alongside the rest of the DOM-facing assets.
  for (const file of manifest.chips.sources.map(artPath)) {
    if (!existsSync(file)) throw new Error(`Chip source missing: ${file}`);
    standaloneSources.push({
      key: toAtlasKey(manifest.chips.keyPrefix, file),
      file,
      kind: 'svg',
      chipSize: manifest.chips.size,
    });
  }

  await rm(atlasDir, { recursive: true, force: true });
  await rm(textureDir, { recursive: true, force: true });
  await mkdir(atlasDir, { recursive: true });
  await mkdir(textureDir, { recursive: true });
  await mkdir(path.dirname(keysFile), { recursive: true });

  const report: Record<string, unknown> = {};
  const atlasKeys: string[] = [];
  const textureKeys: string[] = [];
  const metrics: Record<string, ArtMetric> = {};

  for (const [atlasName, sources] of atlasSources) {
    sources.sort((a, b) => a.key.localeCompare(b.key));

    const duplicates = sources
      .map((source) => source.key)
      .filter((key, index, all) => all.indexOf(key) !== index);
    if (duplicates.length > 0) {
      throw new Error(
        `Duplicate atlas keys in "${atlasName}": ${[...new Set(duplicates)].join(', ')}`,
      );
    }

    for (const scale of manifest.scales) {
      const rendered = await Promise.all(
        sources.map((source) => renderAsset(source, scale, fontDirs)),
      );
      if (atlasName === 'game') rendered.push(...(await renderSkinParts(scale, fontDirs)));

      if (scale === 1) {
        for (const asset of rendered) {
          metrics[asset.key] = await measureContent(asset.png, asset.width, asset.height);
        }
        atlasKeys.push(...rendered.map((asset) => asset.key));
      }
      const size = await packAtlas(atlasName, rendered, scale, manifest, atlasDir);
      report[`${atlasName}@${scale}x`] = { frames: rendered.length, ...size };
    }
  }

  for (const source of standaloneSources.sort((a, b) => a.key.localeCompare(b.key))) {
    if (!existsSync(source.file)) continue;
    for (const scale of manifest.scales) {
      const rendered = await renderAsset(source, scale, fontDirs);
      await writeFile(path.join(textureDir, `${source.key}@${scale}x.png`), rendered.png);
      report[`${source.key}@${scale}x`] = { width: rendered.width, height: rendered.height };
    }
    textureKeys.push(source.key);
  }

  for (const [skinId, skin] of await readSkins()) {
    const key = `dog_portrait_${skinId}`;
    for (const scale of manifest.scales) {
      await writeFile(
        path.join(textureDir, `${key}@${scale}x.png`),
        await renderPortrait(skin, scale, fontDirs),
      );
      report[`${key}@${scale}x`] = { width: PORTRAIT_SIZE * scale, height: PORTRAIT_SIZE * scale };
    }
    textureKeys.push(key);
  }

  const banner = '// GENERATED by tools/build-atlas.ts — do not edit. Run `npm run atlas`.';
  const keySource = [
    banner,
    '',
    `export const ATLAS_NAMES = ${JSON.stringify(Object.keys(manifest.atlases))} as const;`,
    'export type AtlasName = (typeof ATLAS_NAMES)[number];',
    '',
    `export const ATLAS_KEYS = ${JSON.stringify(atlasKeys.sort(), null, 2)} as const;`,
    'export type AtlasKey = (typeof ATLAS_KEYS)[number];',
    '',
    `export const TEXTURE_KEYS = ${JSON.stringify(textureKeys.sort(), null, 2)} as const;`,
    'export type TextureKey = (typeof TEXTURE_KEYS)[number];',
    '',
    `export const ATLAS_SCALES = ${JSON.stringify(manifest.scales)} as const;`,
    '',
  ].join('\n');
  await writeFile(keysFile, keySource, 'utf8');

  const sortedMetrics = Object.fromEntries(
    Object.entries(metrics).sort(([a], [b]) => a.localeCompare(b)),
  );
  const metricsSource = [
    banner,
    '',
    '/**',
    ' * Measured opaque bounds of each atlas frame, in @1x art pixels.',
    ' *',
    ' * Art carries transparent padding, so scaling a whole frame to a world size draws the',
    ' * subject too small. Scale by `width`/`height` and shift by `centreOffsetX/Y` to place',
    ' * the visible content rather than the frame box.',
    ' */',
    'export interface ArtMetric {',
    '  width: number;',
    '  height: number;',
    '  centreOffsetX: number;',
    '  centreOffsetY: number;',
    '}',
    '',
    `export const ART_METRICS: Record<string, ArtMetric> = ${JSON.stringify(sortedMetrics, null, 2)};`,
    '',
  ].join('\n');
  await writeFile(path.join(path.dirname(keysFile), 'art-metrics.ts'), metricsSource, 'utf8');

  await writeFile(
    path.join(atlasDir, 'build-report.json'),
    `${JSON.stringify({ fontsResolved: fontDirs.length > 0, report }, null, 2)}\n`,
    'utf8',
  );

  console.info('Atlas build complete');
  console.table(report);
  console.info(`  atlas frames: ${atlasKeys.length}`);
  console.info(`  standalone textures: ${textureKeys.length}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
