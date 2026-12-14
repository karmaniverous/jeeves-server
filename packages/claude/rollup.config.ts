/**
 * Rollup configuration for the jeeves-server-claude package: the generator, the contracts and their fixtures as separate ESM entries with declarations; dependencies and Node built-ins stay external.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';

import typescriptPlugin from '@rollup/plugin-typescript';
import type { RollupOptions } from 'rollup';

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { dependencies?: Record<string, string> };

const config: RollupOptions = {
  input: {
    index: 'src/index.ts',
    contracts: 'src/contracts/index.ts',
    fixtures: 'src/contracts/fixtures/index.ts',
  },
  external: [
    /^node:/,
    ...Object.keys(pkg.dependencies ?? {}).flatMap((dep) => [
      dep,
      new RegExp(`^${dep}/`),
    ]),
  ],
  output: {
    dir: 'dist',
    format: 'esm',
    entryFileNames: '[name].js',
    chunkFileNames: 'chunks/[name]-[hash].js',
  },
  plugins: [
    typescriptPlugin({
      // Sources only: tests are type-checked by tsconfig.json.
      tsconfig: './tsconfig.build.json',
      outputToFilesystem: false,
      noEmit: false,
      declaration: true,
      declarationDir: 'dist',
      declarationMap: false,
      incremental: false,
      rootDir: 'src',
    }),
  ],
};

export default config;
