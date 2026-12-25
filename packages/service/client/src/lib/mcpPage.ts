/**
 * The Connect pages' pure helpers (next-mcp.md, MCP page): the masked key, the user guide filled with this server's URL and the key (and what the guide page fills in), and the tool list from the MCP tool selection in code (`MCP_TOOL_ENTRIES`, Decision 81), so the page can't drift from what clients get. Pure.
 */

import { SERVER_CATALOG } from '@karmaniverous/jeeves-server-core/catalog';
import {
  MCP_TOOL_ENTRIES,
  MCP_TOOL_PREFIX,
} from '@karmaniverous/jeeves-server-mcp';

/** How many characters of the key a masked key keeps. */
const MASK_KEEP = 4;

/**
 * The key masked: its first characters, the rest as dots.
 *
 * @param key - The key.
 * @returns The masked key, as long as the key.
 */
export const maskKey = (key: string): string =>
  key.slice(0, MASK_KEEP) + '•'.repeat(Math.max(0, key.length - MASK_KEEP));

/** Shown in place of the URL when the instance knows no public origin. */
export const UNKNOWN_SERVER_URL = 'https://<this server>';

/** The `/mcp` URL to show: the server's, or a placeholder. */
export const mcpUrlOrPlaceholder = (url: string | null): string =>
  url ?? `${UNKNOWN_SERVER_URL}/mcp`;

/** What the guide's placeholders become. */
export interface GuideValues {
  /** The `/mcp` URL (or its placeholder). */
  mcpUrl: string;
  /** The key (or its masked form). */
  key: string;
}

/** The guide's own placeholder for the key, kept while no key is known. */
const KEY_PLACEHOLDER = 'YOUR_MCP_KEY';

/**
 * What the guide page fills in: the server's `/mcp` URL and the masked key,
 * or their placeholders for a caller whose key isn't known (no browser
 * session, or no key yet). The guide page has no Reveal, so its key is
 * always masked.
 *
 * @param reply - The key reply, or null when it couldn't be read.
 * @returns URL and key for {@link fillGuide}.
 */
export const guidePageValues = (
  reply: { url: string | null; key: string | null } | null,
): GuideValues => ({
  mcpUrl: mcpUrlOrPlaceholder(reply?.url ?? null),
  key: reply?.key ? maskKey(reply.key) : KEY_PLACEHOLDER,
});

/** HTML-escape text for insertion into rendered HTML. */
const escapeHtml = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

/**
 * The rendered user guide (`guides/mcp-for-users.md`, sanitized by the
 * server) with its placeholders filled: `YOUR_MCP_URL`, `YOUR_SERVER_URL`
 * (the URL without `/mcp`) and `YOUR_MCP_KEY`, each value escaped.
 *
 * @param html - The guide's HTML.
 * @param values - URL and key.
 * @returns The filled HTML.
 */
export function fillGuide(html: string, { mcpUrl, key }: GuideValues): string {
  const serverUrl = mcpUrl.replace(/\/mcp$/, '');
  return html
    .replaceAll('YOUR_MCP_URL', escapeHtml(mcpUrl))
    .replaceAll('YOUR_SERVER_URL', escapeHtml(serverUrl))
    .replaceAll(KEY_PLACEHOLDER, escapeHtml(key));
}

/** One MCP tool as the page lists it. */
export interface McpToolRow {
  /** The tool name clients see (`server_file_content`). */
  name: string;
  /** The catalog entry's description. */
  description: string;
}

/** `fileContent` → `file_content`. */
const snakeCase = (name: string): string =>
  name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/**
 * The MCP tools, from the code's selection, in its order.
 *
 * @returns Name and description of each tool.
 */
export function mcpToolRows(): McpToolRow[] {
  return MCP_TOOL_ENTRIES.map((entry) => ({
    name: `${MCP_TOOL_PREFIX}_${snakeCase(entry)}`,
    description:
      SERVER_CATALOG.entries.find((e) => e.name === entry)?.description ?? '',
  }));
}
