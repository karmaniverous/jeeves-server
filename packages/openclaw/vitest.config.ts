/**
 * Vitest config: the shared preset from `@karmaniverous/repo-tools`, testing
 * against the other packages' source, never their build output (dist/).
 *
 * @module
 */
import { fileURLToPath } from 'node:url';

import { createVitestConfig } from '@karmaniverous/repo-tools/vitest';

export default createVitestConfig({
  root: import.meta.dirname,
  resolve: {
    // Test against workspace source, never build output (dist/).
    // More specific keys first: an alias also matches its sub-paths.
    alias: {
      '@karmaniverous/jeeves-server-core/catalog': fileURLToPath(
        new URL('../core/src/catalog/index.ts', import.meta.url),
      ),
      '@karmaniverous/jeeves-server-sdk': fileURLToPath(
        new URL('../sdk/src/index.ts', import.meta.url),
      ),
      '@karmaniverous/jeeves-server-core': fileURLToPath(
        new URL('../core/src/index.ts', import.meta.url),
      ),
    },
  },
});
