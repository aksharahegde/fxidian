import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const domGlobs = [
  'tests/ui/**/*.test.ts',
  'tests/approval/**/*.test.ts',
  'tests/chat/**/*.test.ts',
  'tests/history/history-modal*.test.ts',
  'tests/settings-tab.test.ts',
  'tests/plugin-wiring.test.ts',
];

export default defineConfig({
  resolve: {
    alias: {
      obsidian: fileURLToPath(new URL('./tests/mocks/obsidian.ts', import.meta.url)),
      'fxidian-core-wasm': fileURLToPath(new URL('./tests/mocks/wasm-stub.ts', import.meta.url)),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'node', environment: 'node', include: ['tests/**/*.test.ts'], exclude: [...domGlobs, 'tests/setup/**'] },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: [...domGlobs, 'tests/setup/**/*.test.ts'],
          setupFiles: ['tests/setup/obsidian-dom.ts'],
        },
      },
    ],
  },
});
