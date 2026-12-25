/**
 * Static server that enforces a Content-Security-Policy without `unsafe-eval`.
 *
 * Verification aid only: reproduces the CSP-restricted hosting that made PixiJS
 * refuse to boot, so the eval-free polyfill import can be proven to fix it.
 *
 *   node tools/csp_server.mjs [dist] [port] [basePath]
 */

import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const root = process.argv[2] ?? 'dist';
const port = Number(process.argv[3] ?? 4173);
const basePath = process.argv[4] ?? '/apache-thunder';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.webm': 'audio/webm',
};

// Deliberately omits 'unsafe-eval'; blob: is required for Pixi worker creation.
const CSP = [
  "default-src 'self'",
  "script-src 'self' blob:",
  "worker-src 'self' blob:",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self' data: blob:",
].join('; ');

createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${port}`);
  let pathname = decodeURIComponent(url.pathname);

  if (pathname === basePath) {
    res.writeHead(302, { Location: `${basePath}/` });
    res.end();
    return;
  }

  if (pathname.startsWith(`${basePath}/`)) pathname = pathname.slice(basePath.length);
  if (pathname === '/' || pathname === '') pathname = '/index.html';

  const filePath = join(root, normalize(pathname).replace(/^(\.\.[/\\])+/, ''));

  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    res.writeHead(404, { 'Content-Security-Policy': CSP, 'Content-Type': 'text/plain' });
    res.end(`not found: ${pathname}`);
    return;
  }

  res.writeHead(200, {
    'Content-Security-Policy': CSP,
    'Content-Type': TYPES[extname(filePath)] ?? 'application/octet-stream',
  });
  createReadStream(filePath).pipe(res);
}).listen(port, () => {
  console.log(`csp-server ready http://localhost:${port}${basePath}/`);
  console.log(`policy: ${CSP}`);
});
