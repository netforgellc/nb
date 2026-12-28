// Draws the app icons from the site's favicon. Run `npm run icons` after changing it; the results are committed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const here = import.meta.dirname;
const svg = readFileSync(join(here, '../site/public/favicon.svg'), 'utf8');
const inner = svg.replace(/^[\s\S]*?<rect[^>]*\/>/, '').replace('</svg>', '');
const BACK = '#3a3f37';
/** The cartridge at `scale` of the square, on the background color or on nothing. */
const draw = (size, scale, back) => {
  const o = 16 - 16 * scale;
  return sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">${back ? `<rect width="32" height="32" fill="${BACK}"/>` : ''}<g transform="translate(${o} ${o}) scale(${scale})">${inner}</g></svg>`,
    ),
  );
};
const save = async (img, path) => {
  mkdirSync(join(here, path, '..'), { recursive: true });
  await img.png().toFile(join(here, path));
};

await save(draw(1024, 1.15, true).flatten({ background: BACK }), 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
// The iPhone's starting screen: one large square, cropped to fit
for (const n of ['', '-1', '-2']) await save(draw(2732, 0.2, true).flatten({ background: BACK }), `ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732${n}.png`);
const res = 'android/app/src/main/res';
for (const [name, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  await save(draw(48 * k, 1.15, true), `${res}/mipmap-${name}/ic_launcher.png`);
  await save(draw(48 * k, 0.95, true), `${res}/mipmap-${name}/ic_launcher_round.png`);
  await save(draw(108 * k, 0.78, false), `${res}/mipmap-${name}/ic_launcher_foreground.png`);
}
writeFileSync(
  join(here, res, 'values/ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BACK}</color>\n</resources>\n`,
);
