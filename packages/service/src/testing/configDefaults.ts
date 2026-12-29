/**
 * Test fixture: the 3.17 config blocks (`mcp`, `files`, `diagrams`, `browse`) as a config that leaves them out parses and resolves, for tests that build a config or runtime config by hand. Test-only.
 *
 * @packageDocumentation
 */

import { resolveLimits } from '../config/resolveLimits.js';
import { jeevesConfigSchema } from '../config/schema.js';

const parsed = jeevesConfigSchema.parse({
  chromePath: 'chrome',
  auth: { modes: ['keys'] },
  keys: { primary: 'seed' },
});

/** The same blocks resolved for the runtime config. */
export const DEFAULT_RUNTIME_LIMITS = resolveLimits(parsed);
