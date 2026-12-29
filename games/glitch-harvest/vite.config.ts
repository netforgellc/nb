import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.BASE_PATH ?? '/glitch-harvest/',
  server: { port: 5176 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900, assetsInlineLimit: 0 },
});
