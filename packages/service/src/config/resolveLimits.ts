/**
 * The 3.17 config blocks in the runtime config: the MCP limits with `mcp.scopes` resolved like any scope value and `mcp.allowedOrigins` (3.19), the file operation limits with `copyMaxMb` falling back to `maxZipSizeMb`, the diagram render limits and the folder listing settings. The schema has already applied every other default and ceiling (Decision 53).
 *
 * @packageDocumentation
 */

import { resolveNamedScopes } from './resolveScopes.js';
import type { JeevesConfig } from './schema.js';
import type { RuntimeConfig } from './types.js';

/**
 * Resolve the 3.17 config blocks.
 *
 * @param config - The validated config.
 * @returns The runtime config's `mcp`, `files`, `diagrams` and `browse`.
 */
export function resolveLimits(
  config: JeevesConfig,
): Pick<RuntimeConfig, 'mcp' | 'files' | 'diagrams' | 'browse'> {
  const { maxImageBytes, maxTextBytes, scopes, allowedOrigins } = config.mcp;
  return {
    mcp: {
      maxImageBytes,
      maxTextBytes,
      scopes: resolveNamedScopes(config.scopes, scopes),
      allowedOrigins,
    },
    files: {
      ...config.files,
      copyMaxMb: config.files.copyMaxMb ?? config.maxZipSizeMb,
    },
    diagrams: { render: { ...config.diagrams.render } },
    browse: { ...config.browse },
  };
}
