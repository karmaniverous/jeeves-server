/**
 * The settings of each MCP tool (next-mcp.md, Tool set; Decisions 34, 40, 49, 63, 75): the `*` path parameter named `path`, `fileContent`'s fixed `raw`, `binary`, `links` and `maxBytes`, and `browse`'s default `limit`, as data plus a pure function of the config limits. No I/O; the service passes the result to jeeves' `registerMcpEndpoint`.
 *
 * @packageDocumentation
 */

import {
  SERVER_CATALOG,
  type ServerEntryName,
} from '@karmaniverous/jeeves-server-core/catalog';

import { MCP_TOOL_ENTRIES } from './mcpTools.js';

/** One MCP tool entry's name. */
export type McpToolEntry = (typeof MCP_TOOL_ENTRIES)[number];

/**
 * Settings for one tool, as jeeves' `McpToolSettings` takes them (that type
 * lives in `@karmaniverous/jeeves/mcp`, which loads the MCP SDK; this
 * package stays browser-safe).
 */
export interface McpToolSetting {
  /** Tool parameter names for entry fields: `{ '*': 'path' }`. */
  readonly inputAliases?: Readonly<Record<string, string>>;
  /** Sent when the caller omits them; still in the schema, overridable. */
  readonly defaults?: Readonly<Record<string, unknown>>;
  /** Always sent; removed from the schema, so a client can't override them. */
  readonly fixed?: Readonly<Record<string, unknown>>;
}

/** The config limits the tool settings depend on (`mcp.*`). */
export interface McpToolLimits {
  /** `mcp.maxTextBytes`: the largest file `server_file_content` returns. */
  readonly maxTextBytes: number;
}

/** The tool parameter that carries an entry's `*` path (a browse path). */
export const MCP_PATH_PARAMETER = 'path';

/** `server_browse`'s batch size when the caller sends no `limit`. */
export const MCP_BROWSE_LIMIT = 100;

/**
 * `server_file_content`'s fixed query, apart from `maxBytes`: source text
 * only, never rendered (Decision 34); a file it can't return as text
 * refused naming `fileImage` or `downloadLink` (Decision 49); a Markdown
 * file's links listed (Decision 75).
 */
export const MCP_FILE_CONTENT_FIXED = {
  /** The source text, never rendered HTML. */
  raw: '1',
  /** Answers 415 for a file that isn't text, instead of only its name. */
  binary: 'refuse',
  /**
   * Lists where a Markdown file's links lead, so the client can follow them.
   */
  links: '1',
} as const;

/**
 * Each MCP tool's settings, from the config limits read at startup.
 *
 * @param limits - The `mcp.*` limits.
 * @returns Settings keyed by entry name, one per entry of
 *   `MCP_TOOL_ENTRIES`, in its order.
 */
export function mcpToolSettings(
  limits: McpToolLimits,
): Record<McpToolEntry, McpToolSetting> {
  const extra: Partial<Record<McpToolEntry, McpToolSetting>> = {
    browse: { defaults: { limit: MCP_BROWSE_LIMIT } },
    fileContent: {
      fixed: { ...MCP_FILE_CONTENT_FIXED, maxBytes: limits.maxTextBytes },
    },
  };
  return Object.fromEntries(
    MCP_TOOL_ENTRIES.map((name) => [
      name,
      {
        ...(hasPathParameter(name)
          ? { inputAliases: { '*': MCP_PATH_PARAMETER } }
          : {}),
        ...extra[name],
      },
    ]),
  ) as Record<McpToolEntry, McpToolSetting>;
}

/** Whether an entry's route has a `*` path parameter. */
const hasPathParameter = (name: ServerEntryName): boolean =>
  SERVER_CATALOG.byName(name).path.includes('*');
