// Copies public/ to dist/ and bundles src/ next to it.
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

process.chdir(import.meta.dirname);
rmSync('dist', { recursive: true, force: true });
cpSync('public', 'dist', { recursive: true });
await build({
  entryPoints: ['src/main.js'],
  outdir: 'dist',
  bundle: true,
  splitting: true, // phones never download the 3D code
  format: 'esm',
  target: 'es2022',
  minify: true,
  logLevel: 'info',
});

// Browsers may keep .css and .js files for hours. Adding a fingerprint of the contents to each link
// (styles.css?v=1a2b3c4d) means a new version of the page never runs with old files.
const page = readFileSync('dist/index.html', 'utf8');
const stamped = page.replace(/(href|src)="([\w-]+\.(?:css|js))"/g, (_, attr, file) => {
  const hash = createHash('sha256').update(readFileSync(`dist/${file}`)).digest('hex').slice(0, 8);
  return `${attr}="${file}?v=${hash}"`;
});
writeFileSync('dist/index.html', stamped);
