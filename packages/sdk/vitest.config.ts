/**
 * Vitest config: the shared preset from `@karmaniverous/repo-tools`. This
 * package has no tests of its own: the service's go through it.
 *
 * @module
 */
import { createVitestConfig } from '@karmaniverous/repo-tools/vitest';

export default createVitestConfig({
  root: import.meta.dirname,
  test: { passWithNoTests: true },
});
