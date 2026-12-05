/**
 * Vitest config for recording the wire baseline: runs only `src/test/wire/wireRecord.record.ts`, which writes every scenario's reply to the file named by `WIRE_RECORD`. Used by `scripts/capture-wire.ts`; not part of `npm test`.
 *
 * Standalone rather than merged with `vitest.config.ts`: the capture copies
 * this file into a worktree of the branch base, where a stale tracked
 * `vitest.config.js` (no core alias) would shadow the `.ts` config in an
 * import, because Vite resolves `.js` before `.ts`. Its aliases and plugin
 * are those of `vitest.config.ts`, so the base's routes resolve the
 * workspace packages they import (core, mcp, SDK) to their source there.
 *
 * @packageDocumentation
 */
import { fileURLToPath } from 'node:url';

import { markdownPlugin } from '@karmaniverous/jeeves/build';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The mcp package, resolved to its source, imports its Markdown content.
  plugins: [markdownPlugin()],
  resolve: {
    // Record against workspace source, never build output (dist/).
    // More specific keys first: an alias also matches its sub-paths.
    alias: {
      '@karmaniverous/jeeves-server-core/catalog': fileURLToPath(
        new URL('../core/src/catalog/index.ts', import.meta.url),
      ),
      '@karmaniverous/jeeves-server-mcp': fileURLToPath(
        new URL('../mcp/src/index.ts', import.meta.url),
      ),
      '@karmaniverous/jeeves-server-sdk': fileURLToPath(
        new URL('../sdk/src/index.ts', import.meta.url),
      ),
      '@karmaniverous/jeeves-server-core': fileURLToPath(
        new URL('../core/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/test/wire/wireRecord.record.ts'],
  },
});
