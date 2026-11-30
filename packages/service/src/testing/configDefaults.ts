/**
 * Test fixture: the 3.17 config blocks (`mcp`, `files`, `diagrams`, `browse`) as a config that leaves them out parses and resolves, for tests that build a config or runtime config by hand. Test-only.
 *
 * @packageDocumentation
 */

import { resolveLimits } from '../config/resolveLimits.js';
import { type JeevesConfig, jeevesConfigSchema } from '../config/schema.js';

const parsed = jeevesConfigSchema.parse({
  chromePath: 'chrome',
  auth: { modes: ['keys'] },
  keys: { primary: 'seed' },
});

/** The parsed blocks, every key at its default. */
export const DEFAULT_CONFIG_BLOCKS: Pick<
  JeevesConfig,
  'mcp' | 'files' | 'diagrams' | 'browse'
> = {
  mcp: parsed.mcp,
  files: parsed.files,
  diagrams: parsed.diagrams,
  browse: parsed.browse,
};

/** The same blocks resolved for the runtime config. */
export const DEFAULT_RUNTIME_LIMITS = resolveLimits(parsed);
