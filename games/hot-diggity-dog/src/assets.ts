/**
 * Resolve a public asset path against the deployment base.
 *
 * Runtime string literals are not rewritten by Vite, so a hardcoded `/atlas/…`
 * resolves against the origin root and 404s when the game is served under a
 * subpath (e.g. `example.com/hot-diggity-dog/`). Prefixing with `BASE_URL`
 * (`/` at the domain root, the configured `base` otherwise) keeps every fetch
 * relative to wherever `index.html` actually lives.
 *
 * `?v=` changes with the art, so a cached copy from an older release is never mixed with new
 * code (see `tools/asset-version.ts`). Pixi passes it on from a sprite map to its image.
 *
 * In the iPhone app the page's address starts with `capacitor://`. Pixi only knows web addresses and
 * would lose the host name, so there it gets the full address.
 */
export function assetUrl(path: string): string {
  const version = import.meta.env.VITE_ASSET_VERSION;
  const query = version === undefined ? '' : `?v=${version}`;
  const page = globalThis.location as Location | undefined;
  const origin = page?.protocol === 'capacitor:' ? `${page.protocol}//${page.host}` : '';
  return `${origin}${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}${query}`;
}
