/**
 * Resolve a public asset path against the deployment base.
 *
 * Runtime string literals are not rewritten by Vite, so a hardcoded `/atlas/…`
 * resolves against the origin root and 404s when the game is served under a
 * subpath (e.g. `example.com/hot-diggity-dog/`). Prefixing with `BASE_URL`
 * (`/` at the domain root, the configured `base` otherwise) keeps every fetch
 * relative to wherever `index.html` actually lives.
 */
export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
}
