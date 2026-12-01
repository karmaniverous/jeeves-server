import { playwright } from '@vitest/browser-playwright';
import { defineConfig, mergeConfig } from 'vitest/config';

import viteConfig from './vite.config.ts';

/**
 * The web client's real-browser tests (T10b decision, 3.17 T12): every
 * `*.browser.test.ts` runs in headless Chromium through Playwright, with the
 * client's own Vite setup (`@/` alias, React, Tailwind) and its styles
 * loaded, so layout, scrolling, sticky positioning and
 * `IntersectionObserver` are real. Every other client test runs on happy-dom
 * in the service package's Vitest.
 */
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      include: ['src/**/*.browser.test.ts'],
      setupFiles: ['src/test/browserSetup.ts'],
      browser: {
        enabled: true,
        headless: true,
        provider: playwright(),
        instances: [{ browser: 'chromium' }],
      },
    },
  }),
);
