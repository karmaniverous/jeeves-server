import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

import { markdownPlugin } from './markdownPlugin.js';

export default defineConfig({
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
    environment: 'node',
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text', 'lcov'],
    },
  },
});
