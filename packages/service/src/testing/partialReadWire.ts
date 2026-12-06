/**
 * The fixture of the `fileContent` partial-read tests: the MCP wire app, reset for each test, with a Markdown file `big.md` of mixed line endings in the content root, and a helper that reads a file with a query. Test support.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, beforeEach } from 'vitest';

import { type McpWire, startMcpWire } from './mcpWire.js';
import { call } from './wireCalls.js';

/** What `big.md` holds: front matter, CRLF and LF lines, a link. */
export const DOC =
  '---\ntitle: Big\n---\n# One\r\n\r\nsee [other](edit.md) beta\nBeta\nbeta again\n';

/** The running fixture: set by {@link usePartialReadFixture}'s hooks. */
export const wire = { mcp: undefined as unknown as McpWire };

/** Register the hooks that start the app once and remake `big.md` per test. */
export function usePartialReadFixture(): void {
  beforeAll(async () => {
    wire.mcp = await startMcpWire();
  });
  afterAll(async () => {
    await wire.mcp.wire.close();
  });
  beforeEach(() => {
    wire.mcp.wire.reset();
    wire.mcp.apply();
    fs.writeFileSync(path.join(wire.mcp.wire.contentDir, 'big.md'), DOC);
  });
}

/** A `fileContent` reply's body, or the standard error body. */
type Body = Record<string, unknown> & { code?: string; message?: string };

/**
 * GET `fileContent` for a file of the content root, as the admin session.
 *
 * @param query - The query string, with its `?`.
 * @param rel - The file (default: `big.md`).
 * @returns Status, body and the body's key order.
 */
export async function content(query: string, rel = 'big.md') {
  const reply = await call(
    wire.mcp.wire.app,
    'GET',
    `/api/file${wire.mcp.wire.rootUrl}/${rel}${query}`,
  );
  return { status: reply.status, body: reply.body as Body, keys: reply.keys };
}
