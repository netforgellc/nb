import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

/**
 * Deploy root. Defaults to `/apache-thunder/`; override per environment:
 *
 *   BASE_PATH=/ npm run build            -> domain root
 *   BASE_PATH=/games/thunder npm run build
 *   BASE_PATH=https://cdn.example.com/thunder npm run build
 *
 * Gameplay code must never hardcode this. Runtime asset URLs are built from
 * `import.meta.env.BASE_URL`, which Vite derives from the value below.
 */
const DEFAULT_BASE = '/apache-thunder';

/**
 * Vite requires a leading and trailing slash (or a full origin). Accepts
 * `apache-thunder`, `/apache-thunder`, or `/apache-thunder/` and normalises.
 */
function normalizeBase(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '/') return '/';

  // Absolute origins are passed through; only the trailing slash is enforced.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
  }

  const withLead = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLead.endsWith('/') ? withLead : `${withLead}/`;
}

export default defineConfig({
  base: normalizeBase(process.env.BASE_PATH ?? DEFAULT_BASE),
  publicDir: 'public',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
  },
});
