/**
 * knip config: the shared preset from `@karmaniverous/repo-tools`, with an
 * entry and a project for every workspace. Seeded once; this file is the
 * repo's to change.
 *
 * @module
 */
import { createKnipConfig } from '@karmaniverous/repo-tools/knip';

export default createKnipConfig({
  root: import.meta.dirname,
  overrides: {
    // Each is a build of its own in rollup.config.ts: the plugins' hook scripts.
    'packages/claude': {
      entry: [
        'src/hooks/jeevesMain.ts',
        'src/hooks/launchMain.ts',
        'src/hooks/nodeCheckMain.ts',
        'src/review/main.ts',
        'src/admin/main.ts',
      ],
    },
    'packages/service': {
      entry: [
        // The CLI, and the script an installed system service runs.
        'src/cli/index.ts',
        'src/cli/start-server.ts',
        // Run by hand, as CONTRIBUTING.md describes, or from its own header.
        'src/dev-server.ts',
        'test-docs/*.js',
        // Loaded by scripts/capture-wire.ts, in a checkout of the recorded ref.
        'src/test/wire/wireRecord.record.ts',
      ],
      vitest: { config: ['vitest.config.ts', 'vitest.wire-record.config.ts'] },
      includeEntryExports: true,
    },
    'packages/service/client': {
      project: ['src/**/*.css'],
      ignore: ['src/components/ui/**'],
      // The second is run by hand: npx vite --config vite.config.dev.ts
      vite: { config: ['vite.config.ts', 'vite.config.dev.ts'] },
      includeEntryExports: true,
    },
  },
});
