import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { assetVersion } from './tools/asset-version';

const CSP_BASE = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
];

const productionCsp = [...CSP_BASE, "connect-src 'self' data: blob:"].join('; ');
// Vite HMR needs WebSocket connections; every other directive matches production.
const developmentCsp = [...CSP_BASE, "connect-src 'self' data: blob: ws: wss:"].join('; ');

// Dev serves at the domain root so e2e/tests can hit `/`. The production build and
// `vite preview` deploy under the subpath. Override the subpath with BASE_PATH.
const subpathBase = process.env.BASE_PATH ?? '/hot-diggity-dog/';

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? subpathBase : '/',
  plugins: [assetVersion(fileURLToPath(new URL('./public', import.meta.url)))],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    target: 'esnext',
    assetsInlineLimit: 0,
    sourcemap: true,
  },
  server: {
    open: false,
    headers: { 'Content-Security-Policy': developmentCsp },
  },
  preview: {
    headers: { 'Content-Security-Policy': productionCsp },
  },
}));
