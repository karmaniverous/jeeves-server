// @vitest-environment node
/**
 * Search stays scoped through `/mcp` (next-mcp.md, Tool set: "a test with a scoped MCP key proves it"; Decisions 32, 214): with the watcher answering hits across the corpus, `server_search` with a scoped insider's MCP key returns only what the insider's scopes allow, with a key whose insider is denied a folder everything but that folder, and with an unscoped insider's key everything. The watcher is stubbed at `fetch`; the server's own filtering runs for real.
 */

import path from 'node:path';

import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

import { toWatcherPath } from './services/watcher.js';
import { CLOSED_PORT_URL } from './test/wire/wireFetchGuard.js';
import {
  connectMcp,
  type McpTestClient,
  routeErrorOf,
} from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

/** Corpus files the stubbed watcher reports as hits. */
const HITS = ['doc.md', 'public/shared.md', 'private/secret.md'];

let mcp: McpWire;
let restoreFetch: () => void;

beforeAll(async () => {
  mcp = await startMcpWire();
  // The wire app points the watcher at a closed loopback port: answer its
  // search there, pass everything else on.
  const guarded = globalThis.fetch;
  const watcher = new URL(CLOSED_PORT_URL).host;
  globalThis.fetch = vi.fn(
    (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const method =
        init?.method ?? (input instanceof Request ? input.method : 'GET');
      if (
        url.host !== watcher ||
        method !== 'POST' ||
        !url.pathname.endsWith('/search')
      )
        return guarded(input, init);
      const results = HITS.map((rel, i) => ({
        id: String(i),
        score: 1 - i / 10,
        payload: {
          // As the watcher reports paths: forward slashes, lower-case drive.
          file_path: toWatcherPath(
            path.join(mcp.wire.contentDir, ...rel.split('/')),
          ),
          chunk_text: `text of ${rel}`,
        },
      }));
      return Promise.resolve(Response.json(results));
    },
  );
  restoreFetch = () => {
    globalThis.fetch = guarded;
  };
});

afterAll(async () => {
  restoreFetch();
  await mcp.wire.close();
});

/** The corpus paths a key's `server_search` returns. */
async function searchAs(key: string): Promise<string[]> {
  const client: McpTestClient = await connectMcp(mcp.wire.app, key);
  try {
    const result = await client.callTool({
      name: 'server_search',
      arguments: { query: 'text' },
    });
    expect(routeErrorOf(result)).toBeUndefined();
    const prefix = `${mcp.wire.rootUrl.replace(/^\//, '')}/`;
    return (
      JSON.parse(textOf(result)) as { results: { browsePath: string }[] }
    ).results
      .map((r) => r.browsePath.slice(prefix.length))
      .sort();
  } finally {
    await client.close();
  }
}

it("returns a scoped insider's MCP key only what the insider's scopes allow", async () => {
  expect(await searchAs(MCP_KEYS.scoped)).toEqual(['public/shared.md']);
});

it("returns an unscoped insider's MCP key everything", async () => {
  expect(await searchAs(MCP_KEYS.admin)).toEqual([...HITS].sort());
});

it('leaves out what an insider is denied', async () => {
  expect(await searchAs(MCP_KEYS.denied)).toEqual([
    'doc.md',
    'public/shared.md',
  ]);
});
