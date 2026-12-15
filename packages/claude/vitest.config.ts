import { markdownPlugin } from '@karmaniverous/jeeves/build';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [markdownPlugin()],
  test: {
    environment: 'node',
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/test/**'],
      reporter: ['text', 'lcov'],
    },
  },
});
