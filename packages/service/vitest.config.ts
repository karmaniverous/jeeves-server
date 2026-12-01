import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

/**
 * Web-client tests that need a real browser (layout, scrolling, sticky
 * positioning, IntersectionObserver): `*.browser.test.ts`, run in headless
 * Chromium (T10b decision, 3.17 T12). Every other test runs on happy-dom.
 */
const BROWSER_TESTS = 'client/src/**/*.browser.test.ts';

export default defineConfig({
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
      // The web client's own `@/` alias (client/vite.config.ts), for client
      // tests that import client modules.
      '@': fileURLToPath(new URL('./client/src', import.meta.url)),
    },
  },
  test: {
    globals: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'happy-dom',
          exclude: [
            'dist/**',
            '.rollup.cache/**',
            '**/node_modules/**',
            BROWSER_TESTS,
          ],
        },
      },
      {
        extends: true,
        // The web client's styles (client/vite.config.ts), so layout tests
        // see the real CSS.
        plugins: [tailwindcss()],
        test: {
          name: 'browser',
          include: [BROWSER_TESTS],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
