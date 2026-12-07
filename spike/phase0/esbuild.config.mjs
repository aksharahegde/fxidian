import esbuild from 'esbuild';
import { copyFileSync } from 'node:fs';
await esbuild.build({
  entryPoints: ['main.ts'], bundle: true, outfile: 'dist/main.js', format: 'cjs', platform: 'browser',
  target: 'es2022', external: ['obsidian', 'electron'], conditions: ['browser'], logLevel: 'info',
});
copyFileSync('manifest.json', 'dist/manifest.json');
copyFileSync('node_modules/libfx/fx-core.wasm', 'dist/fx-core.wasm');
