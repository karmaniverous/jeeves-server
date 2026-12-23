/**
 * Rollup config: the shared preset's JavaScript build from
 * `@karmaniverous/repo-tools`, written as one file per module. The layout is
 * part of what the package promises: installed system services name
 * `dist/src/cli/index.js` (see guides/deployment.md), `service install`
 * registers `dist/src/cli/start-server.js`, and modules find the package root
 * and `dist/client` from their own folder.
 *
 * @module
 */
import { createRollupConfig } from '@karmaniverous/repo-tools/rollup';

const entries = {
  server: 'src/server.ts',
  cli: 'src/cli/index.ts',
  'start-server': 'src/cli/start-server.ts',
};
const [build] = createRollupConfig({ entries });

export default {
  ...build,
  input: Object.values(entries),
  output: {
    dir: 'dist',
    format: 'esm',
    preserveModules: true,
    preserveModulesRoot: '.',
  },
};
