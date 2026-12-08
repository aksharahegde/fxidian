import esbuild from 'esbuild';
import builtins from 'builtin-modules';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const wasmSource = resolve('node_modules/libfx/fx-core.wasm');
const production = process.argv[2] === 'production';

const options = {
  entryPoints: ['src/main.ts'],
  bundle: true,
  outfile: 'main.js',
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  conditions: ['browser'],
  loader: { '.wasm': 'binary' },
  alias: { 'fxidian-core-wasm': wasmSource },
  external: ['obsidian', 'electron', ...builtins],
  sourcemap: production ? false : 'inline',
  minify: production,
  logLevel: 'info',
};

if (!existsSync(wasmSource)) {
  console.error(`Missing ${wasmSource}. Run npm install first.`);
  process.exit(1);
}

if (production) {
  await esbuild.build(options);
} else {
  const ctx = await esbuild.context(options);
  await ctx.watch();
}
