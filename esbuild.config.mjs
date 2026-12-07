import esbuild from 'esbuild';
import builtins from 'builtin-modules';
import { copyFileSync, existsSync } from 'node:fs';

const production = process.argv[2] === 'production';

const options = {
  entryPoints: ['src/main.ts'],
  bundle: true,
  outfile: 'main.js',
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  conditions: ['browser'],
  external: ['obsidian', 'electron', ...builtins],
  sourcemap: production ? false : 'inline',
  minify: production,
  logLevel: 'info',
};

const wasmSource = 'node_modules/libfx/fx-core.wasm';
if (!existsSync(wasmSource)) {
  console.error(`Missing ${wasmSource}. Run npm install first.`);
  process.exit(1);
}
copyFileSync(wasmSource, 'fx-core.wasm');

if (production) {
  await esbuild.build(options);
} else {
  const ctx = await esbuild.context(options);
  await ctx.watch();
}
