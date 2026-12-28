// https://docs.expo.dev/guides/using-eslint/
const path = require('node:path');
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

/** File names under src/ are kebab-case, as docs/guidelines/code-standards.md says. */
const kebabCaseFilenames = {
  create(context) {
    return {
      Program(node) {
        const name = path.basename(context.filename);
        if (name !== name.toLowerCase()) context.report({ node, message: `'${name}' is not kebab-case.` });
      },
    };
  },
};

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', 'android/*', 'modules/engine/android/*', 'modules/engine/nuvio-runtime/*', 'scripts/*'] },
  // The player predates these React Compiler rules. New code should not add to the warnings.
  { rules: { 'react-hooks/immutability': 'warn', 'react-hooks/refs': 'warn', 'react-hooks/set-state-in-effect': 'warn', 'react-hooks/purity': 'warn' } },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { nuvstream: { rules: { 'kebab-case-filenames': kebabCaseFilenames } } },
    rules: {
      'nuvstream/kebab-case-filenames': 'error',
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['../../*'], message: 'Use the @/ path alias.' }] },
      ],
    },
  },
  // Node runs the tests directly, so they import by relative path. The root layout imports global.css.
  { files: ['src/app/_layout.tsx', 'src/**/__tests__/**', 'src/shared/services/**/*.ts'], rules: { 'no-restricted-imports': 'off' } },
]);
