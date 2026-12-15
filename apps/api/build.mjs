// Bundles the API for Vercel into dist/app.js: src/app.ts with its relative imports and
// the workspace packages (@lamp/shared ships TypeScript source) inlined, and every npm
// dependency left external for Vercel to trace from node_modules. Vercel runs this
// `build` script, then deploys the Hono app it finds in the output directory (`dist`,
// set in vercel.json). See "Stack" in context/architecture.md.
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const pkg = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf-8'));
const external = Object.keys(pkg.dependencies).filter((name) => !name.startsWith('@lamp/'));

await build({
  entryPoints: ['src/app.ts'],
  outfile: 'dist/app.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  external,
  sourcemap: true,
  logLevel: 'info',
});
