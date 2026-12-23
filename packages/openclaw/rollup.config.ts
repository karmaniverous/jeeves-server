/**
 * Rollup config: the shared preset from `@karmaniverous/repo-tools`. Seeded
 * once; this file is the repo's to change.
 *
 * @module
 */
import { createRollupConfig } from '@karmaniverous/repo-tools/rollup';

export default createRollupConfig({ entries: { index: 'src/index.ts' } });
