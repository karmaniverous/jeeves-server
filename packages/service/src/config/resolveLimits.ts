/**
 * The 3.17 config blocks in the runtime config: the MCP limits and `mcp.allowedOrigins` (3.19), the file operation limits with `copyMaxMb` falling back to `maxZipSizeMb`, the diagram render limits and the folder listing settings. The schema has already applied every other default and ceiling (Decision 53).
 *
 * @packageDocumentation
 */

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
  return {
    mcp: { ...config.mcp },
    files: {
      ...config.files,
      copyMaxMb: config.files.copyMaxMb ?? config.maxZipSizeMb,
    },
    diagrams: { render: { ...config.diagrams.render } },
    browse: { ...config.browse },
  };
}
