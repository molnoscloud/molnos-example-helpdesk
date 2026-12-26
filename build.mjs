import { build } from 'esbuild';
import { readdir } from 'node:fs/promises';
import path from 'node:path';

const SRC_DIR = path.resolve('functions');
const OUT_DIR = path.resolve('dist');

const entryPoints = (await readdir(SRC_DIR, { withFileTypes: true }))
  .filter(
    (entry) =>
      entry.isFile() &&
      entry.name.endsWith('.mjs') &&
      entry.name !== 'config.mjs' &&
      entry.name !== 'lib.mjs'
  )
  .map((entry) => path.join(SRC_DIR, entry.name));

if (entryPoints.length === 0) {
  console.log('No MJS files found.');
  process.exit(0);
}

await build({
  entryPoints,
  bundle: true,
  minify: true,
  target: 'es2020',
  outbase: SRC_DIR,
  outdir: OUT_DIR,
  platform: 'node',
  format: 'esm',
  logLevel: 'info'
});
