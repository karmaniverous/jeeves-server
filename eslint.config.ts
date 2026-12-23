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
  ...createEslintConfig({ tsconfigRootDir: import.meta.dirname }),
  { ...reactHooks.configs.flat.recommended, files: client },
  { ...reactRefresh.configs.vite, files: client },
];
