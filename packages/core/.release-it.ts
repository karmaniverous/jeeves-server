/**
 * release-it config: the shared preset from `@karmaniverous/repo-tools`, for
 * the kinds this package has. Seeded once; this file is the repo's to change.
 *
 * @module
 */
import { createReleaseItConfig } from '@karmaniverous/repo-tools/release-it';

export default createReleaseItConfig({
  cwd: import.meta.dirname,
  // openapi.json carries the version, and the build inlines it.
  afterBump: ['npm run openapi'],
});
