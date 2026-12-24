// @vitest-environment node
/**
 * The Connect page's connection scenarios against the real `/mcp` (next-mcp.md, MCP page; verification row "page shows working connection snippets"): the curl test's exact requests list the tools and answer who the key is; the page's tool list is exactly what `tools/list` gives; every snippet carries the URL, and the key wherever the snippet holds it.
 *
 * @packageDocumentation
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { fillGuide, mcpToolRows } from '../client/src/lib/mcpPage.js';
import {
  curlRequests,
  MCP_KEY_ENV,
  MCP_SNIPPETS,
} from '../client/src/lib/mcpSnippets.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

const URL = 'https://wire.test/mcp';
const KEY = MCP_KEYS.admin;

/** Send one curl request through `/mcp`; its JSON-RPC result. */
async function send(index: number): Promise<Record<string, unknown>> {
  const { headers, body } = curlRequests({ url: URL, key: KEY })[index];
  const res = await mcp.wire.app.inject({
    method: 'POST',
    url: '/mcp',
    headers,
    payload: JSON.stringify(body),
  });
  expect(res.statusCode).toBe(200);
  expect(res.headers['content-type']).toMatch(/^application\/json/);
  const reply = res.json<{ result?: Record<string, unknown> }>();
  expect(reply.result).toBeDefined();
  return reply.result ?? {};
}

describe('curl connection test', () => {
  it('tools/list answers exactly the tools the page lists', async () => {
    const result = await send(0);
    const names = (result.tools as { name: string }[]).map((t) => t.name);
    expect(names.sort()).toEqual(
      mcpToolRows()
        .map((r) => r.name)
        .sort(),
    );
    expect(names).toHaveLength(23);
  });

  it('tools/call answers who the key is', async () => {
    const result = await send(1);
    expect(result.isError).toBeFalsy();
    const [content] = result.content as { type: string; text: string }[];
    expect(JSON.parse(content.text)).toMatchObject({
      authenticated: true,
      email: WIRE_EMAILS.admin,
    });
  });
});

describe('snippets', () => {
  it.each(MCP_SNIPPETS.map((s) => [s.id, s] as const))(
    '%s carries the URL, and the key where the file holds it',
    (id, snippet) => {
      const text = snippet.text({ url: URL, key: KEY });
      expect(text).toContain(URL);
      // VS Code prompts for the key; Codex reads it from the environment.
      expect(text.includes(KEY)).toBe(!['vscode', 'codex'].includes(id));
    },
  );

  it.each(
    MCP_SNIPPETS.filter((s) => s.language === 'json').map(
      (s) => [s.id, s] as const,
    ),
  )('%s is valid JSON', (_id, snippet) => {
    expect(() => {
      JSON.parse(snippet.text({ url: URL, key: KEY }));
    }).not.toThrow();
  });

  it('Codex reads the key from the environment, never from the file', () => {
    const codex = MCP_SNIPPETS.find((s) => s.id === 'codex');
    const toml = codex?.text({ url: URL, key: KEY }) ?? '';
    expect(toml).not.toContain(KEY);
    expect(toml.split('\n')).toContain(
      `bearer_token_env_var = "${MCP_KEY_ENV}"`,
    );
    expect(codex?.note).toContain(MCP_KEY_ENV);
  });

  it('has a unique id and a vendor doc link each', () => {
    const ids = MCP_SNIPPETS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of MCP_SNIPPETS) expect(s.docs).toMatch(/^https:\/\//);
  });
});

describe('the guide for users (guides/mcp-for-users.md)', () => {
  it('reaches the page rendered with every placeholder whole, so the page fills them all', async () => {
    const res = await mcp.wire.app.inject({
      url: '/api/public-content/mcp-for-users',
    });
    expect(res.statusCode).toBe(200);
    const { html } = res.json<{ html: string }>();
    for (const placeholder of [
      'YOUR_MCP_URL',
      'YOUR_SERVER_URL',
      'YOUR_MCP_KEY',
    ])
      expect(html).toContain(placeholder);
    const filled = fillGuide(html, { mcpUrl: URL, key: KEY });
    expect(filled).not.toMatch(/YOUR_[A-Z_]+/);
    expect(filled).toContain(KEY);
    expect(filled).toContain('https://wire.test/api/upload/');
  });
});
