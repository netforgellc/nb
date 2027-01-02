import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: process.env.BASE_PATH ?? '/voxel-space/',
  server: { port: 5177 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900, assetsInlineLimit: 0 },
  // Some tests make dozens of whole maps, which takes a while on a busy machine
  test: { testTimeout: 60000 },
});
