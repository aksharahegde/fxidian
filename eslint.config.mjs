import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['node_modules/', 'main.js', 'spike/', 'coverage/', 'esbuild.config.mjs', 'eslint.config.mjs'] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'no-restricted-imports': ['error', { paths: [{ name: 'libfx', message: 'Import libfx only in src/backend/libfx-backend.ts and src/backend/engine-options.ts.' }] }],
    },
  },
  {
    files: ['src/backend/libfx-backend.ts', 'src/backend/engine-options.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
);
