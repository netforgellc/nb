import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.BASE_PATH ?? '/nice-things/',
  server: { port: 5180 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900, assetsInlineLimit: 0 },
});
