/**
 * The Chromium that tests of a real browser drive: the one the web client's browser tests install. Such tests are skipped, with a warning, where it isn't installed, so a local release doesn't need it; never in CI, where a missing one fails them. Reads the file system and writes the warning.
 *
 * @packageDocumentation
 */

import { existsSync } from 'node:fs';

import { chromium } from 'playwright';

/** Whether to skip tests that need the browser. */
export const noBrowser =
  !process.env.CI && !existsSync(chromium.executablePath());

// Vitest drops the console output of a file whose tests are all skipped.
if (noBrowser)
  process.stderr.write(
    `Tests in Chrome skipped: no Chromium at ${chromium.executablePath()}. Install it with: npx playwright install chromium\n`,
  );
