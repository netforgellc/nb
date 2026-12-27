import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.BASE_PATH ?? '/skyburst/',
  server: { port: 5174 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
