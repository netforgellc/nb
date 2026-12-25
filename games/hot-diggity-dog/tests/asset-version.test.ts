import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assetUrl } from '../src/assets';
import { fingerprint, versionLinks } from '../tools/asset-version';

describe('asset versioning', () => {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'hdd-'));
    writeFileSync(path.join(dir, 'game.png'), 'old');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true });
  });

  it('changes the version when the art changes, and only then', () => {
    const before = fingerprint(dir);
    expect(fingerprint(dir)).toBe(before);
    writeFileSync(path.join(dir, 'game.png'), 'new');
    expect(fingerprint(dir)).not.toBe(before);
  });

  it('versions links made in code', () => {
    vi.stubEnv('VITE_ASSET_VERSION', 'abc');
    expect(assetUrl('/atlas/game@1x.json')).toMatch(/atlas\/game@1x\.json\?v=abc$/);
  });

  it('versions links in stylesheets and HTML, leaving others alone', () => {
    expect(versionLinks("url('/textures/a@2x.png') url('/fonts/b.woff2')", '1')).toBe(
      "url('/textures/a@2x.png?v=1') url('/fonts/b.woff2?v=1')",
    );
    expect(versionLinks('<link href="/src/hud.css" />', '1')).toBe('<link href="/src/hud.css" />');
  });
});
