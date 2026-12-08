/**
 * Config schemas for the 3.17 limits, the MCP fence and `mcp.allowedOrigins` (3.19): `mcp`, `files`, `diagrams` and `browse`. Every key is optional with the default of the spec's next-api.md (Config keys); a limit with a ceiling refuses a higher value (Decision 53).
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import {
  CONFIG_LIMIT_CEILINGS as CEILING,
  CONFIG_LIMIT_DEFAULTS as DEFAULT,
} from './catalog/limits.js';
import { scopesSchema } from './configAuthSchema.js';

/** A positive integer limit, at most `ceiling`, defaulting to `fallback`. */
function limit(ceiling: number, fallback: number, describe: string) {
  return z
    .number()
    .int()
    .positive()
    .max(ceiling)
    .default(fallback)
    .describe(
      `${describe} Default ${String(fallback)}, at most ${String(ceiling)}.`,
    );
}

/**
 * Whether the MCP origin check can ever match this allow-list entry: a
 * hostname exactly as a browser's `Origin` parses to it (`URL.hostname`:
 * lower case, punycode, IPv6 in brackets, no scheme, port or path), or
 * `<scheme>://*` for a scheme other than `http` and `https` (a browser
 * extension's, whose ids differ per install). Anything else never matches.
 */
function isMatchableOriginEntry(entry: string): boolean {
  const wildcard = /^([a-z][a-z0-9+.-]*):\/\/\*$/.exec(entry);
  if (wildcard) return wildcard[1] !== 'http' && wildcard[1] !== 'https';
  if (entry.includes('*')) return false; // no browser sends one; '*' alone means any
  try {
    return new URL(`https://${entry}`).hostname === entry;
  } catch {
    return false;
  }
}

/** MCP limits, the MCP fence and the origins `/mcp` accepts (Decisions 63, 71, 149). */
export const mcpConfigSchema = z.object({
  maxImageBytes: limit(
    CEILING.mcpMaxImageBytes,
    DEFAULT.mcpMaxImageBytes,
    'Largest image fileImage returns (bytes); also jeeves maxImageBytes.',
  ),
  maxTextBytes: limit(
    CEILING.mcpMaxTextBytes,
    DEFAULT.mcpMaxTextBytes,
    'Largest file the MCP fileContent tool returns as text (bytes).',
  ),
  /**
   * A scope value (a name, a list of names, or `{ allow, deny }`) applied to
   * every MCP key as a fence, beside the built-in protected paths.
   */
  scopes: scopesSchema
    .optional()
    .describe(
      'Scope applied to every MCP key as a fence (Decision 71); without it only the built-in protected paths apply.',
    ),
  /**
   * Browser origins `/mcp` accepts (Decision 149): `'*'` for any, or a list
   * of hostnames (and `<scheme>://*` wildcards for extension schemes), passed
   * to jeeves' `registerMcpEndpoint`. An entry that could never match an
   * `Origin` fails validation.
   */
  allowedOrigins: z
    .union([
      z.literal('*'),
      z.array(
        z.string().refine(isMatchableOriginEntry, {
          error:
            'Each mcp.allowedOrigins entry must be a hostname as browsers send it (lower case; no scheme, port or path; IPv6 in brackets), or <scheme>://* for a non-web scheme such as moz-extension://*',
        }),
      ),
    ])
    .default('*')
    .describe(
      "Browser origins /mcp accepts: '*' (any; the default, Decision 149) or a list of hostnames as browsers send them (lower case, no scheme or port), with <scheme>://* for an extension scheme such as moz-extension://*.",
    ),
});

/** File operation limits (Decisions 43, 53, 55, 97, 111). */
export const filesConfigSchema = z.object({
  createBase64MaxBytes: limit(
    CEILING.filesCreateBase64MaxBytes,
    DEFAULT.filesCreateBase64MaxBytes,
    'Largest decoded contentBase64 fileCreate accepts (bytes).',
  ),
  uploadMaxMb: limit(
    CEILING.filesUploadMaxMb,
    DEFAULT.filesUploadMaxMb,
    'Largest fileUpload body (MiB).',
  ),
  /** Total size of a copy or cross-drive move (MiB); default `maxZipSizeMb`. */
  copyMaxMb: z
    .number()
    .positive()
    .optional()
    .describe(
      'Largest total size of a copy or cross-drive move (MiB). Default maxZipSizeMb.',
    ),
  downloadLinkTtlMinutes: limit(
    CEILING.filesDownloadLinkTtlMinutes,
    DEFAULT.filesDownloadLinkTtlMinutes,
    'Expiry of a downloadLink (minutes).',
  ),
  uploadLinkTtlMinutes: limit(
    CEILING.filesUploadLinkTtlMinutes,
    DEFAULT.filesUploadLinkTtlMinutes,
    'Expiry of an uploadLink (minutes).',
  ),
  textMaxMb: limit(
    CEILING.filesTextMaxMb,
    DEFAULT.filesTextMaxMb,
    'Largest text file fileEdit, a ranged fileContent read (startLine, lineCount) and find read (MiB).',
  ),
});

/**
 * Diagram render limits: `renderDiagram`'s time and source limits (Decision
 * 52), and the size of the one render pool every local diagram render
 * shares (rows T27b, T27c).
 */
export const diagramsConfigSchema = z.object({
  render: z
    .object({
      timeoutMs: limit(
        CEILING.diagramsRenderTimeoutMs,
        DEFAULT.diagramsRenderTimeoutMs,
        'Time limit of one renderDiagram render (ms), and the longest any diagram render waits for a render slot.',
      ),
      maxSourceBytes: limit(
        CEILING.diagramsRenderMaxSourceBytes,
        DEFAULT.diagramsRenderMaxSourceBytes,
        'Largest renderDiagram source (bytes).',
      ),
      maxConcurrent: limit(
        CEILING.diagramsRenderMaxConcurrent,
        DEFAULT.diagramsRenderMaxConcurrent,
        'Local diagram renders (mermaid-cli, PlantUML jar) running at once, shared by every caller and path; read at startup.',
      ),
    })
    .prefault({}),
});

/** Folder listing settings (Decision 40). */
export const browseConfigSchema = z.object({
  sortCacheSeconds: z
    .number()
    .int()
    .positive()
    .default(DEFAULT.browseSortCacheSeconds)
    .describe(
      `How long a folder's list sorted by size or modified is cached (seconds). Default ${String(DEFAULT.browseSortCacheSeconds)}.`,
    ),
});
