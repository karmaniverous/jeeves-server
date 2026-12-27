/**
 * Rollup config: the shared preset from `@karmaniverous/repo-tools` for the
 * generator, the contracts and their fixtures; and, built from the same preset,
 * the plugin's hook scripts, each one self-contained (dependencies bundled),
 * since a plugin's hooks run without `node_modules`.
 *
 * @module
 */
import { markdownPlugin } from '@karmaniverous/jeeves/build';
import { createRollupConfig } from '@karmaniverous/repo-tools/rollup';
import type { LogHandler, LogLevel, RollupLog, RollupOptions } from 'rollup';

/** Zod's own files, which the hook scripts bundle. */
const ZOD = /[\\/]node_modules[\\/]zod[\\/]/;

/**
 * Drops the warning zod's published files raise when bundled (comments
 * written for esbuild that Rollup can't place), and passes every other log on.
 *
 * @param level - The log's level.
 * @param log - The log.
 * @param handler - Rollup's default handler.
 */
const onLog = (level: LogLevel, log: RollupLog, handler: LogHandler): void => {
  if (log.code !== 'INVALID_ANNOTATION' || !ZOD.test(log.id ?? ''))
    handler(level, log);
};

/**
 * One hook script, which `readPackageFiles()` places in a plugin's `hooks/`:
 * the preset's JavaScript build, with nothing external but Node's built-ins.
 *
 * @param name - The script's name, without `.mjs`.
 * @param input - Its entry module.
 * @param dir - `dist/plugin-hooks` for the instance plugin's scripts,
 *   `dist/skills-hooks` for `jeeves-skills`', `dist/admin-hooks` for
 *   `jeeves-admin`'s.
 * @returns Its configuration.
 */
const hookScript = (
  name: string,
  input: string,
  dir = 'dist/plugin-hooks',
): RollupOptions => {
  const [build] = createRollupConfig({
    entries: { [name]: input },
    plugins: () => [markdownPlugin()],
  });
  return {
    ...build,
    external: [/^node:/],
    onLog,
    output: { dir, format: 'esm', entryFileNames: '[name].mjs' },
  };
};

export default [
  ...createRollupConfig({
    entries: {
      index: 'src/index.ts',
      contracts: 'src/contracts/index.ts',
      fixtures: 'src/contracts/fixtures/index.ts',
    },
  }),
  ...['dist/plugin-hooks', 'dist/skills-hooks', 'dist/admin-hooks'].map((dir) =>
    hookScript('launch', 'src/hooks/launchMain.ts', dir),
  ),
  hookScript('jeeves', 'src/hooks/jeevesMain.ts'),
  hookScript('node-check', 'src/hooks/nodeCheckMain.ts'),
  hookScript('review', 'src/review/main.ts', 'dist/skills-hooks'),
  hookScript('admin', 'src/admin/main.ts', 'dist/admin-hooks'),
];
