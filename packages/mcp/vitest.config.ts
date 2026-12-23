/**
 * Vitest config: the shared preset from `@karmaniverous/repo-tools`, testing
 * against the other packages' source, never their build output (dist/).
 *
 * @module
 */
import { fileURLToPath } from 'node:url';

import { markdownPlugin } from '@karmaniverous/jeeves/build';
import { createVitestConfig } from '@karmaniverous/repo-tools/vitest';

export default createVitestConfig({
  root: import.meta.dirname,
  plugins: [markdownPlugin()],
  resolve: {
    // Test against workspace source, never build output (dist/).
    alias: {
      '@karmaniverous/jeeves-server-core/catalog': fileURLToPath(
        new URL('../core/src/catalog/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    restoreMocks: true,
  },
});
