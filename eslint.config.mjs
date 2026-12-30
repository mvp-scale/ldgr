// npm run lint: ESLint's recommended rules, and a limit on how large and how tangled one function may be.
// Functions that were over a limit when the linter came may only shrink: eslint-suppressions.json counts them, so a new one fails, and
// eslint-ceilings.json holds the size of each (scripts/ceilings.mjs). After making one smaller, lower both:
//   npx eslint adapters bin core modules console --prune-suppressions && node scripts/ceilings.mjs --lower
import js from '@eslint/js';
import globals from 'globals';

const limits = {
  complexity: ['error', 15],
  'max-depth': ['error', 4],
  'max-lines-per-function': ['error', 60],
  'max-statements': ['error', 30],
};

export default [
  { files: ['{adapters,bin,core,modules}/**/*.mjs'], languageOptions: { globals: globals.node } },
  { files: ['console/**/*.js'], languageOptions: { globals: globals.browser } },
  {
    files: ['{adapters,bin,core,modules}/**/*.mjs', 'console/**/*.js'],
    rules: {
      ...js.configs.recommended.rules,
      // `const { sig, ...rest } = line` is how a field is left out of a copy: `sig` is named to be dropped.
      'no-unused-vars': ['error', { ignoreRestSiblings: true }],
      ...limits,
    },
  },
];
