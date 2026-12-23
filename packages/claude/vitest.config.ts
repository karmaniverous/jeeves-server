/**
 * Vitest config: the shared preset from `@karmaniverous/repo-tools`, with the
 * package's Markdown imports.
 *
 * @module
 */
import { markdownPlugin } from '@karmaniverous/jeeves/build';
import { createVitestConfig } from '@karmaniverous/repo-tools/vitest';

export default createVitestConfig({
  root: import.meta.dirname,
  plugins: [markdownPlugin()],
  test: {
    restoreMocks: true,
    coverage: {
      exclude: ['src/test/**'],
    },
  },
});
