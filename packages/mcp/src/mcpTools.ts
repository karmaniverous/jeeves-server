/**
 * The catalog entries jeeves-server's MCP endpoint offers as tools (next-mcp.md, Tool set; Decisions 34, 39, 41, 43, 47, 72, 73; `uploadLink` from 3.18, Decision 97; `record` from 3.20, Decision 179; `sharing` and `transcript` from 3.23, Decisions 249 and 251), in the guide's order. Pure data.
 *
 * @packageDocumentation
 */

import type { ServerEntryName } from '@karmaniverous/jeeves-server-core/catalog';

/** Tool name prefix: a tool is `server_` plus its entry name in snake case. */
export const MCP_TOOL_PREFIX = 'server';

/**
 * The catalog entries an MCP client gets as tools (next-mcp.md, Tool set),
 * in the guide's order. Tool names are `server_` plus the entry name in
 * snake case (`fileContent` is `server_file_content`).
 */
export const MCP_TOOL_ENTRIES = [
  'status',
  'authStatus',
  'guide',
  'drives',
  'browse',
  'linkInfo',
  'resolvePath',
  'fileContent',
  'fileImage',
  'downloadLink',
  'uploadLink',
  'renderDiagram',
  'search',
  'searchFacets',
  'fileWrite',
  'fileEdit',
  'fileCreate',
  'directoryCreate',
  'pathCopy',
  'pathMove',
  'pathRename',
  'pathDelete',
  'record',
  'sharing',
  'transcript',
] as const satisfies readonly ServerEntryName[];
