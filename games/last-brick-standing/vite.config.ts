import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: process.env.BASE_PATH ?? '/last-brick-standing/',
  server: { port: 5176 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900, assetsInlineLimit: 0 },
  // The scripted games take minutes, so use every core
  test: { maxWorkers: '100%' },
});
