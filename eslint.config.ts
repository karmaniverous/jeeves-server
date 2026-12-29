/**
 * ESLint config: the shared level from `@karmaniverous/repo-tools`, plus
 * React's rules for the web client. Seeded once; this file is the repo's to
 * change.
 *
 * @module
 */
import { createEslintConfig } from '@karmaniverous/repo-tools/eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

const client = ['packages/service/client/src/**/*.{ts,tsx}'];

export default [
  ...createEslintConfig({
    justifyTests: true,
    tsconfigRootDir: import.meta.dirname,
  }),
  {
    // The hooks' launcher and Node check run on whatever Node a machine has,
    // before the plugin's own Node is set up: anything but Node's built-ins may
    // not load there, and then no hook of the plugin runs, without a word.
    files: [
      'packages/claude/src/hooks/{json,launch,launchMain,nodeCheckMain,nodeSource,nodeVersion,output,ownNode,sessionNode,sessionStart,stdio,template}.ts',
      'packages/claude/src/hooks/state/{fsErrors,lock}.ts',
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?!node:|\\.)',
              allowTypeImports: true,
              message:
                "This runs on an old Node: import only Node's built-ins.",
            },
          ],
        },
      ],
    },
  },
  { ...reactHooks.configs.flat.recommended, files: client },
  { ...reactRefresh.configs.vite, files: client },
];
