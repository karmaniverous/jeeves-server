/**
 * Rollup configuration for the jeeves-server-claude package: the generator, the contracts and their fixtures as separate ESM entries with declarations, dependencies and Node built-ins external; and the plugin's hook scripts in `dist/plugin-hooks/`, each one self-contained (dependencies bundled), since a plugin's hooks run without `node_modules`.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';

import { markdownPlugin } from '@karmaniverous/jeeves/build';
import nodeResolve from '@rollup/plugin-node-resolve';
import typescriptPlugin from '@rollup/plugin-typescript';
import type { LogHandler, LogLevel, RollupLog, RollupOptions } from 'rollup';

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { dependencies?: Record<string, string> };

const library: RollupOptions = {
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

/** Zod's own files, which the hook scripts bundle. */
const ZOD = /[\\/]node_modules[\\/]zod[\\/]/;

/**
 * Drops the two warnings zod's published files raise when bundled (comments
 * written for esbuild that Rollup can't place, and zod's own circular
 * imports), and passes every other log on.
 *
 * @param level - The log's level.
 * @param log - The log.
 * @param handler - Rollup's default handler.
 */
const onLog = (level: LogLevel, log: RollupLog, handler: LogHandler): void => {
  const fromZod =
    (log.code === 'INVALID_ANNOTATION' && ZOD.test(log.id ?? '')) ||
    (log.code === 'CIRCULAR_DEPENDENCY' &&
      (log.ids ?? []).every((id) => ZOD.test(id)));
  if (!fromZod) handler(level, log);
};

/**
 * One hook script, which `readPackageFiles()` places in a plugin's `hooks/`:
 * self-contained, its dependencies bundled.
 *
 * @param name - The script's name, without `.mjs`.
 * @param input - Its entry module.
 * @param dir - `dist/plugin-hooks` for the instance plugin's scripts,
 *   `dist/skills-hooks` for `jeeves-skills`'.
 * @returns Its configuration.
 */
const hookScript = (
  name: string,
  input: string,
  dir = 'dist/plugin-hooks',
): RollupOptions => ({
  input: { [name]: input },
  external: [/^node:/],
  onLog,
  output: {
    dir,
    format: 'esm',
    entryFileNames: '[name].mjs',
  },
  plugins: [
    markdownPlugin(),
    nodeResolve(),
    typescriptPlugin({
      tsconfig: './tsconfig.build.json',
      outputToFilesystem: false,
      noEmit: false,
      declaration: false,
      incremental: false,
      rootDir: 'src',
    }),
  ],
});

export default [
  library,
  hookScript('jeeves', 'src/hooks/jeevesMain.ts'),
  hookScript('node-check', 'src/hooks/nodeCheckMain.ts'),
  hookScript('review', 'src/review/main.ts', 'dist/skills-hooks'),
];
