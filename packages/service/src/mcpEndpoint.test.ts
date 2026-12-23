// @vitest-environment node
/**
 * `/mcp`'s front door and startup settings (Decisions 47, 53, 59, 63; T27): only a valid MCP key as `Authorization: Bearer` gets in (no credential, an invalid or non-MCP key, the session cookie and `X-API-Key` are 401), any browser origin is admitted by default (Decision 149; `mcpOrigins.test.ts` narrows it), a tool call carries the caller's `authorization` and no other header, and the tool settings, image cap and body limit are the config's at startup.
 */

import fs from 'node:fs';
import path from 'node:path';

import { composeContent } from '@karmaniverous/jeeves';
import { toToolName } from '@karmaniverous/jeeves/catalog';
import {
  INITIALIZE,
  resultOf,
  rpcTo,
  textOf,
} from '@karmaniverous/jeeves/mcp/testing';
import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import {
  MCP_TOOL_PREFIX,
  SERVER_RULES,
} from '@karmaniverous/jeeves-server-mcp';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig, initConfig } from './config/index.js';
import {
  MCP_API_KEY_ERROR,
  MCP_COOKIE_ERROR,
  MCP_KEY_REQUIRED_ERROR,
} from './mcp/mcpAuthenticate.js';
import { mcpBodyLimit } from './mcp/mcpBodyLimit.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from './test/wire/wireFixture.js';
import {
  bearer,
  browsePathOf,
  buildServerApp,
  connectMcp,
  routeErrorOf,
} from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
});

/** An `initialize` with these headers. */
const initialize = (headers: Record<string, string>) =>
  rpcTo(mcp.wire.app, 'initialize', INITIALIZE, { headers });

const ADMIN = bearer(MCP_KEYS.admin);
const SESSION = `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`;

describe('front door', () => {
  it('admits a valid MCP key, with the server instructions', async () => {
    const res = await initialize(ADMIN);
    expect(res.statusCode).toBe(200);
    // The instance line, then the rules recipe evaluated here on its own: not the guide.
    expect(resultOf(res).instructions).toBe(
      'This connector is Wire (wire.test).\n\n' +
        (await composeContent(SERVER_RULES, {
          context: 'runtime',
          from: import.meta.url,
          logger: { info: () => undefined, warn: () => undefined },
        })),
    );
  });

  it.each([
    ['no credential', {}, MCP_KEY_REQUIRED_ERROR],
    ['a session cookie alone', { cookie: SESSION }, MCP_COOKIE_ERROR],
    [
      'a session cookie beside a valid MCP key',
      { ...ADMIN, cookie: `theme=dark; ${SESSION}` },
      MCP_COOKIE_ERROR,
    ],
    [
      'X-API-Key beside a valid MCP key',
      { ...ADMIN, 'x-api-key': 'anything' },
      MCP_API_KEY_ERROR,
    ],
    ['an invalid bearer token', bearer('nope'), 'Invalid bearer token'],
    [
      "an insider's key as a bearer token",
      bearer(computeInsiderKey(WIRE_SEEDS.admin)),
      'Invalid bearer token',
    ],
    [
      'the MCP key of an insider with no login seed',
      bearer(MCP_KEYS.noSeed),
      'Invalid bearer token',
    ],
    [
      'a Basic Authorization header',
      { authorization: 'Basic eDp5' },
      MCP_KEY_REQUIRED_ERROR,
    ],
  ])('refuses %s with 401', async (_name, headers, message) => {
    const res = await initialize(headers);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ code: 'SERVER_UNAUTHORIZED', message });
  });

  it('admits other cookies beside a valid MCP key', async () => {
    const res = await initialize({ ...ADMIN, cookie: 'theme=dark' });
    expect(res.statusCode).toBe(200);
  });

  it('admits any browser origin by default (Decision 149)', async () => {
    const foreign = await initialize({ ...ADMIN, origin: 'https://evil.test' });
    expect(foreign.statusCode).toBe(200);
    const local = await initialize({
      ...ADMIN,
      origin: 'http://localhost:1934',
    });
    expect(local.statusCode).toBe(200);
  });
});

describe('forwarded headers', () => {
  it("sends a tool call the caller's authorization and no other header", async () => {
    const client = await connectMcp(mcp.wire.app, MCP_KEYS.admin);
    const inject = vi.spyOn(mcp.wire.app, 'inject');
    try {
      await client.callTool({
        name: toToolName(MCP_TOOL_PREFIX, 'authStatus'),
        arguments: {},
      });
      const calls = (inject.mock.calls as unknown as [unknown][]).map(
        ([options]) => options as { url?: string; headers?: object },
      );
      const toolCall = calls.find((c) => c.url?.startsWith('/api/auth/status'));
      expect(toolCall).toBeDefined();
      const names = Object.keys(toolCall?.headers ?? {}).map((h) =>
        h.toLowerCase(),
      );
      expect(names).toContain('authorization');
      expect(names).not.toContain('cookie');
      expect(names).not.toContain('x-api-key');
      expect(names).not.toContain('mcp-protocol-version');
    } finally {
      inject.mockRestore();
      await client.close();
    }
  });
});

describe('settings read at startup', () => {
  let app: FastifyInstance;
  const LIMITS = {
    maxTextBytes: 16,
    maxImageBytes: 50,
    createBase64MaxBytes: 300,
  };

  beforeAll(async () => {
    mcp.wire.reset();
    mcp.apply();
    const configPath = getConfig().configPath;
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<
      string,
      Record<string, unknown>
    >;
    config.mcp = {
      ...config.mcp,
      maxTextBytes: LIMITS.maxTextBytes,
      maxImageBytes: LIMITS.maxImageBytes,
    };
    config.files = { createBase64MaxBytes: LIMITS.createBase64MaxBytes };
    fs.writeFileSync(configPath, JSON.stringify(config));
    initConfig(configPath);
    app = await buildServerApp();
    // The running config goes back to the defaults; the app keeps its own.
    mcp.apply();
  });

  afterAll(async () => {
    await app.close();
  });

  const at = (rel: string) => browsePathOf(mcp.wire.rootUrl, rel);
  const callOn = async (entry: string, args: Record<string, unknown>) => {
    const client = await connectMcp(app, MCP_KEYS.admin);
    try {
      return await client.callTool({
        name: toToolName(MCP_TOOL_PREFIX, entry),
        arguments: args,
      });
    } finally {
      await client.close();
    }
  };

  it('fixes fileContent maxBytes to mcp.maxTextBytes (413 naming downloadLink)', async () => {
    expect(
      routeErrorOf(await callOn('fileContent', { path: at('doc.md') })),
    ).toMatchObject({ statusCode: 413, code: 'SERVER_TOO_LARGE' });
    expect(
      routeErrorOf(await callOn('fileContent', { path: at('doc.md') }))
        ?.message,
    ).toContain('downloadLink');
    const small = await callOn('fileContent', { path: at('public/shared.md') });
    expect(routeErrorOf(small)).toBeUndefined();
  });

  it('caps image results at mcp.maxImageBytes', async () => {
    const result = await callOn('fileImage', { path: at('image.png') });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(String(LIMITS.maxImageBytes));
  });

  it('limits the /mcp body to the base64 of files.createBase64MaxBytes', async () => {
    const limit = mcpBodyLimit(LIMITS.createBase64MaxBytes);
    const content = Buffer.alloc(LIMITS.createBase64MaxBytes, 7);
    const created = await callOn('fileCreate', {
      path: at('cap.bin'),
      contentBase64: content.toString('base64'),
    });
    expect(routeErrorOf(created)).toBeUndefined();
    expect(fs.readFileSync(path.join(mcp.wire.contentDir, 'cap.bin'))).toEqual(
      content,
    );

    const over = await rpcTo(
      app,
      'tools/call',
      {
        name: toToolName(MCP_TOOL_PREFIX, 'fileCreate'),
        arguments: { path: at('over.md'), content: 'x'.repeat(limit) },
      },
      { headers: ADMIN },
    );
    expect(over.statusCode).toBe(413);
  });

  it('defaults browse to batches of 100, which the caller may change', async () => {
    const dir = path.join(mcp.wire.contentDir, 'many');
    fs.mkdirSync(dir);
    for (let i = 0; i < 101; i++)
      fs.writeFileSync(path.join(dir, `f${String(i).padStart(3, '0')}.md`), '');
    const listing = (args: Record<string, unknown>) =>
      callOn('browse', { path: at('many'), ...args }).then(
        (r) =>
          JSON.parse(textOf(r)) as { entries: unknown[]; nextCursor?: string },
      );
    const batch = await listing({});
    expect(batch.entries).toHaveLength(100);
    expect(batch.nextCursor).toBeDefined();
    expect((await listing({ limit: 5 })).entries).toHaveLength(5);
  });
});
