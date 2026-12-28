import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.BASE_PATH ?? '/glitch-harvest/',
  server: { port: 5176 },
  // look.html is a page for judging the art. LOOK=1 builds it too.
  build: { target: 'es2022', chunkSizeWarningLimit: 900, rollupOptions: process.env.LOOK ? { input: ['index.html', 'look.html'] } : {} },
});
