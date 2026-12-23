/**
 * Rollup config: the shared preset from `@karmaniverous/repo-tools`, with the
 * `content/` Markdown inlined.
 *
 * @module
 */
import { markdownPlugin } from '@karmaniverous/jeeves/build';
import { createRollupConfig } from '@karmaniverous/repo-tools/rollup';

export default createRollupConfig({
  entries: { index: 'src/index.ts' },
  plugins: () => [markdownPlugin()],
});
