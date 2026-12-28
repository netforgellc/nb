import { path } from 'pixi.js';
import { afterEach, expect, it, vi } from 'vitest';
import { assetUrl } from '../src/assets';

afterEach(() => vi.unstubAllGlobals());

it('stays a plain path on the website', () => {
  vi.stubGlobal('location', { protocol: 'https:', host: 'example.org' });
  expect(assetUrl('/atlas/game@2x.json')).toMatch(/^\/[^:]*atlas\/game@2x\.json/);
});

it('keeps its host in the iPhone app, also for the image next to a sprite map', () => {
  vi.stubGlobal('location', { protocol: 'capacitor:', host: 'localhost' });
  const url = assetUrl('atlas/game@2x.json');
  expect(url).toMatch(/^capacitor:\/\/localhost\/.*atlas\/game@2x\.json/);
  expect(path.toAbsolute(url, 'capacitor://localhost/hot-diggity-dog/index.html')).toBe(url);
  expect(path.join(path.dirname(url), 'game@2x.png')).toMatch(
    /^capacitor:\/\/localhost\/.*atlas\/game@2x\.png$/,
  );
});
