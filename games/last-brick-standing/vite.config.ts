import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.BASE_PATH ?? '/last-brick-standing/',
  server: { port: 5176 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
