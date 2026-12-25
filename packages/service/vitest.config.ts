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
  // The mcp package, resolved to its source, imports its Markdown content.
  plugins: [markdownPlugin()],
  resolve: {
    // Test against workspace source, never build output (dist/).
    // More specific keys first: an alias also matches its sub-paths.
    alias: {
      '@karmaniverous/jeeves-server-claude/contracts/fixtures': fileURLToPath(
        new URL('../claude/src/contracts/fixtures/index.ts', import.meta.url),
      ),
      '@karmaniverous/jeeves-server-claude/contracts': fileURLToPath(
        new URL('../claude/src/contracts/index.ts', import.meta.url),
      ),
      '@karmaniverous/jeeves-server-claude': fileURLToPath(
        new URL('../claude/src/index.ts', import.meta.url),
      ),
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
      // The web client's own `@/` alias (client/vite.config.ts), for client
      // tests that import client modules.
      '@': fileURLToPath(new URL('./client/src', import.meta.url)),
    },
  },
  test: {
    // The server is tested in Node, where it runs. The client is tested in
    // happy-dom, whose `fetch` would print every connection a server test
    // expects to be refused.
    projects: [
      {
        extends: true,
        test: {
          name: 'server',
          environment: 'node',
          exclude: ['client/**'],
        },
      },
      {
        extends: true,
        test: {
          name: 'client',
          environment: 'happy-dom',
          include: ['client/src/**/*.test.{ts,tsx}'],
        },
      },
    ],
    // Only a failing test's output is worth reading.
    silent: 'passed-only',
    env: {
      // Runtime content reads this global root, never the machine's global
      // installs: its stand-in jeeves shows the guide's platform part is read
      // at runtime.
      JEEVES_GLOBAL_ROOT: fileURLToPath(
        new URL('./src/test/fixtures/global-root', import.meta.url),
      ),
    },
    exclude: [
      // The client's real-browser tests run in its own Vitest
      // (client/vitest.config.ts), in Chromium.
      'client/src/**/*.browser.test.ts',
    ],
    // The client's sources, beside the preset's own src/.
    coverage: {
      include: ['client/src/**/*.{ts,tsx}'],
      exclude: ['client/src/**/*.test.ts', 'client/src/test/**'],
    },
  },
});
