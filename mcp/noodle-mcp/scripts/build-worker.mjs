// Bundles worker.js and its dependencies into dist/worker.js: one ES module for Cloudflare
// Workers (paste into the dashboard editor, or `wrangler deploy dist/worker.js`).
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
await build({
  entryPoints: [path.join(PKG, 'worker.js')],
  outfile: path.join(PKG, 'dist', 'worker.js'),
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022',
  conditions: ['workerd', 'worker', 'browser'], minify: false, legalComments: 'eof', logLevel: 'warning',
});
console.log('built dist/worker.js');
