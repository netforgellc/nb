import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.BASE_PATH ?? '/yeti-or-not/',
  server: { port: 5175 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
