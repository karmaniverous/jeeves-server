/**
 * Rollup config: the shared preset from `@karmaniverous/repo-tools`, for the
 * main entry and the browser-safe `./catalog` sub-path.
 *
 * @module
 */
import { createRollupConfig } from '@karmaniverous/repo-tools/rollup';

export default createRollupConfig({
  entries: { index: 'src/index.ts', catalog: 'src/catalog/index.ts' },
});
