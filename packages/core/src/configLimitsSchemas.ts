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
 * Schemes a `<scheme>://*` entry can't use: the web ones, which the origin
 * check doesn't honour as wildcards, and those whose origins browsers send
 * as `null`, which it always denies.
 */
const UNMATCHABLE_WILDCARD_SCHEMES = new Set([
  'http',
  'https',
  'file',
  'data',
  'blob',
  'about',
]);

/**
 * Whether the MCP origin check can ever match this allow-list entry. It
 * compares `URL.hostname` exactly, so an entry is one of:
 * - a web hostname as a browser's `Origin` parses to it (lower case,
 *   punycode, IPv6 in brackets; no scheme, port or path);
 * - an extension id exactly as its origin spells it (no dot; the case kept,
 *   as a non-web scheme keeps it, e.g. Safari's upper-case UUIDs);
 * - `<scheme>://*` for an extension scheme (not `http`, `https` or a scheme
 *   whose origin is opaque).
 * `*`, `null`, an empty entry and anything else never match.
 */
function isMatchableOriginEntry(entry: string): boolean {
  const wildcard = /^([a-z][a-z0-9+.-]*):\/\/\*$/.exec(entry);
  if (wildcard) return !UNMATCHABLE_WILDCARD_SCHEMES.has(wildcard[1]);
  // No browser sends a `*` host; `'*'` alone (not in a list) means any.
  if (!entry || entry.includes('*') || entry === 'null') return false;
  const hostnameUnder = (scheme: string): string | undefined => {
    try {
      return new URL(`${scheme}://${entry}`).hostname;
    } catch {
      return undefined;
    }
  };
  return (
    hostnameUnder('https') === entry ||
    (!entry.includes('.') && hostnameUnder('chrome-extension') === entry)
  );
}

/** MCP limits, the MCP fence and the origins `/mcp` accepts (Decisions 63, 71, 149). */
export const mcpConfigSchema = z.object({
  /** The largest image an MCP client is sent, in bytes. */
  maxImageBytes: limit(
    CEILING.mcpMaxImageBytes,
    DEFAULT.mcpMaxImageBytes,
    'Largest image fileImage returns (bytes); also jeeves maxImageBytes.',
  ),
  /**
   * The largest file the MCP `fileContent` tool returns whole, in bytes. A
   * larger one is read in parts or downloaded.
   */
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
   * of hostnames (extension ids and `<scheme>://*` for extension schemes), passed
   * to jeeves' `registerMcpEndpoint`. An entry that could never match an
   * `Origin` fails validation.
   */
  allowedOrigins: z
    .union([
      z.literal('*'),
      z.array(
        z.string().refine(isMatchableOriginEntry, {
          error:
            'Each mcp.allowedOrigins entry must be a hostname as browsers send it (lower case, punycode; no scheme, port or path; IPv6 in brackets), an extension id exactly as its origin spells it, or <scheme>://* for an extension scheme such as moz-extension://*',
        }),
      ),
    ])
    .default('*')
    .describe(
      "Browser origins /mcp accepts: '*' (any; the default, Decision 149) or a list of hostnames as browsers send them (lower case, punycode; no scheme, port or path), extension ids as their origins spell them, and <scheme>://* for an extension scheme such as moz-extension://*.",
    ),
});

/** File operation limits (Decisions 43, 53, 55, 97, 111). */
export const filesConfigSchema = z.object({
  /**
   * The largest `contentBase64` that `fileCreate` takes, in bytes once decoded.
   */
  createBase64MaxBytes: limit(
    CEILING.filesCreateBase64MaxBytes,
    DEFAULT.filesCreateBase64MaxBytes,
    'Largest decoded contentBase64 fileCreate accepts (bytes).',
  ),
  /** The largest `fileUpload` body, in MiB. */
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
  /**
   * Minutes a new download link lasts. Links already issued keep their expiry.
   */
  downloadLinkTtlMinutes: limit(
    CEILING.filesDownloadLinkTtlMinutes,
    DEFAULT.filesDownloadLinkTtlMinutes,
    'Expiry of a downloadLink (minutes).',
  ),
  /**
   * Minutes a new upload link lasts. Links already issued keep their expiry.
   */
  uploadLinkTtlMinutes: limit(
    CEILING.filesUploadLinkTtlMinutes,
    DEFAULT.filesUploadLinkTtlMinutes,
    'Expiry of an uploadLink (minutes).',
  ),
  /**
   * The largest text file the server loads to edit it, search it or return some
   * of its lines, in MiB.
   */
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
  /** Every limit has a default, so the object can be left out. */
  render: z
    .object({
      /**
       * Milliseconds one `renderDiagram` render may take, and the longest any
       * render waits for its turn.
       */
      timeoutMs: limit(
        CEILING.diagramsRenderTimeoutMs,
        DEFAULT.diagramsRenderTimeoutMs,
        'Time limit of one renderDiagram render (ms), and the longest any diagram render waits for a render slot.',
      ),
      /** The largest source `renderDiagram` takes, in bytes. */
      maxSourceBytes: limit(
        CEILING.diagramsRenderMaxSourceBytes,
        DEFAULT.diagramsRenderMaxSourceBytes,
        'Largest renderDiagram source (bytes).',
      ),
      /**
       * How many local renders run at once, whoever asks. Read at startup, so a
       * change needs a restart.
       */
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
  /**
   * Seconds the sizes and times behind a sorted listing are reused. A file
   * changed outside the server can keep its old place that long; new and
   * deleted files show at once.
   */
  sortCacheSeconds: z
    .number()
    .int()
    .positive()
    .default(DEFAULT.browseSortCacheSeconds)
    .describe(
      `How long a folder's list sorted by size or modified is cached (seconds). Default ${String(DEFAULT.browseSortCacheSeconds)}.`,
    ),
});
