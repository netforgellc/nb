import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/** Fingerprint of every file in a folder: changes whenever any name or content does. */
export function fingerprint(dir: string): string {
  const hash = createHash('sha256');
  if (existsSync(dir)) {
    const files = readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(entry.parentPath, entry.name))
      .sort();
    for (const file of files) hash.update(path.relative(dir, file)).update(readFileSync(file));
  }
  return hash.digest('hex').slice(0, 10);
}

/** Add `?v=` to quoted links to public art and fonts, as written in our CSS and HTML. */
export function versionLinks(source: string, version: string): string {
  return source.replace(/(["'])(\/(?:textures|fonts)\/[^"'?]+)\1/g, `$1$2?v=${version}$1`);
}

/**
 * Give everything in `public/` a new address whenever the art changes.
 *
 * Those files keep their names between releases, so a browser or CDN may go on serving last
 * week's sprite sheet beside today's sprite map, and dogs lose their heads. `assetUrl()` adds
 * the version to links made in code; this covers the stylesheets and `index.html`.
 */
export function assetVersion(publicDir: string): Plugin {
  const version = fingerprint(publicDir);
  return {
    name: 'asset-version',
    enforce: 'pre',
    config: () => ({
      define: { 'import.meta.env.VITE_ASSET_VERSION': JSON.stringify(version) },
    }),
    transform: (code, id) =>
      id.split('?')[0]?.endsWith('.css') === true
        ? { code: versionLinks(code, version), map: null }
        : null,
    transformIndexHtml: { order: 'pre', handler: (html) => versionLinks(html, version) },
  };
}
