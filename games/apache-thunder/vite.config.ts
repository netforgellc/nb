import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { defineConfig } from 'vite';

// Files in public/ keep their names, so browsers may hold on to old ones. The address of each carries this stamp, which changes
// whenever any of them does.
const stamp = createHash('sha256');
const dir = fileURLToPath(new URL('./public', import.meta.url));
for (const f of (readdirSync(dir, { recursive: true }) as string[]).sort()) {
  const path = `${dir}/${f}`;
  if (statSync(path).isFile()) stamp.update(f).update(readFileSync(path));
}

export default defineConfig({
  base: process.env.BASE_PATH ?? '/apache-thunder/',
  define: { __ASSETS__: JSON.stringify(stamp.digest('hex').slice(0, 10)) },
  server: { port: 5176 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
