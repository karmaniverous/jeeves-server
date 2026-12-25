/**
 * The Claude plugin routes through the real app (spec 3.20 Design 5, Decision 170): with a build served, the marketplace and both zips without a credential (the zips immutable and streamed), `/status` and `server_status` carrying the `claude` object; an unknown or since-pruned zip 404; and with no plugin, both routes 404 and no `claude` object anywhere.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import * as claudePackage from '@karmaniverous/jeeves-server-claude';
import {
  claudeStatusSchema,
  marketplaceSchema,
} from '@karmaniverous/jeeves-server-claude/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig, reloadConfig } from './config/index.js';
import { startDigest } from './services/claude/buildInputs.js';
import {
  type ClaudePlugin,
  setClaudePlugin,
  startClaudePlugin,
} from './services/claude/claudePlugin.js';
import { logEvent } from './services/eventLog.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import { patchConfig } from './testing/grantWire.js';
import { connectMcp } from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;
let plugin: ClaudePlugin;
let cacheDir: string;

beforeAll(async () => {
  mcp = await startMcpWire();
  cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-routes-'));
  const inputs = {
    packageVersion: '0.1.0',
    packageFiles: await claudePackage.readPackageFiles(),
    generalSkills: {},
  };
  plugin = await startClaudePlugin({
    config: {
      ...getConfig(),
      eventQueuePath: path.join(cacheDir, 'event-queue.jsonl'),
      publicUrl: 'https://jeeves.example.com',
    },
    prepared: {
      module: claudePackage,
      start: { ...inputs, digest: startDigest(inputs) },
      workspace: false,
    },
    logger: { info: () => undefined, warn: () => undefined },
  });
});
afterAll(async () => {
  setClaudePlugin(undefined);
  await mcp.wire.close();
  fs.rmSync(cacheDir, { recursive: true, force: true });
});

const get = (url: string) => mcp.wire.app.inject({ method: 'GET', url });

/** `claudeDashboard` as an insider's browser session (the admin's by default). */
const dashboard = (email: string = WIRE_EMAILS.admin) =>
  mcp.wire.app.inject({
    method: 'GET',
    url: '/api/claude',
    headers: {
      cookie: `jeeves_session=${createSessionCookie(email, WIRE_SESSION_SECRET)}`,
    },
  });

/** `server_status`'s reply, through an MCP key. */
const serverStatus = async (): Promise<Record<string, unknown>> => {
  const client = await connectMcp(mcp.wire.app, MCP_KEYS.admin);
  try {
    const result = await client.callTool({ name: 'server_status' });
    return JSON.parse(textOf(result)) as Record<string, unknown>;
  } finally {
    await client.close();
  }
};

describe('with a build served', () => {
  beforeAll(() => {
    setClaudePlugin(plugin);
  });

  it('serves the marketplace without a credential, never cached', async () => {
    const res = await get('/claude/marketplace.json');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
    const market = marketplaceSchema.parse(res.json());
    expect(market.name).toBe('jeeves-example-com');
  });

  it('serves each zip it names, immutable, as the pinned bytes', async () => {
    const market = marketplaceSchema.parse(
      (await get('/claude/marketplace.json')).json(),
    );
    for (const entry of market.plugins) {
      const file = entry.source.url.split('/').at(-1) ?? '';
      // As clients fetch it: the URL's path, its version's `+` unencoded.
      expect(file).toContain('+');
      const res = await get(new URL(entry.source.url).pathname);
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('application/zip');
      expect(res.headers['content-length']).toBe(
        String(fs.statSync(plugin.zipPath(file) ?? '').size),
      );
      expect(res.headers['cache-control']).toBe(
        'public, max-age=31536000, immutable',
      );
      expect(res.headers['content-disposition']).toBe(
        `attachment; filename="${file}"`,
      );
      expect(res.rawPayload).toEqual(
        fs.readFileSync(plugin.zipPath(file) ?? ''),
      );
    }
  });

  it('answers 404 for a zip it does not name', async () => {
    const res = await get('/claude/jeeves-skills-0.0.1.zip');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'SERVER_NOT_FOUND' });
  });

  it.each([
    ['404 for a zip pruned since it was named', 'pruned.zip', 404],
    // A NUL byte fails the open the same way on every platform.
    ['500 for a zip it cannot open', 'bad\0.zip', 500],
  ])('answers %s', async (_what, rel, status) => {
    setClaudePlugin({ ...plugin, zipPath: () => path.join(cacheDir, rel) });
    try {
      const res = await get('/claude/jeeves-skills-0.1.0.zip');
      expect(res.statusCode).toBe(status);
      expect(res.json()).toMatchObject(
        status === 404
          ? { code: 'SERVER_NOT_FOUND' }
          : { message: 'The server could not complete the request.' },
      );
    } finally {
      setClaudePlugin(plugin);
    }
  });

  it('tells the dashboard what is served, with both zips', async () => {
    const res = await dashboard();
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const status = plugin.status();
    const base = String(status?.marketplaceUrl).replace(
      /marketplace\.json$/,
      '',
    );
    expect(res.json()).toEqual({
      served: {
        ...status,
        pluginUrl: `${base}jeeves-example-com-${String(status?.plugin.version)}.zip`,
        skillsUrl: `${base}jeeves-skills-${String(status?.skills.version)}.zip`,
      },
      error: null,
      transcripts: { folder: null, lastAt: null, lastFailed: false },
    });
  });

  it('tells each insider only their own transcripts', async () => {
    const config = getConfig();
    const prior = config.claude;
    config.claude = { ...prior, transcriptRoot: '/j/claude/' };
    try {
      logEvent({
        event: 'claude-transcript',
        matched: true,
        insider: WIRE_EMAILS.scoped,
        exitCode: 0,
      });
      logEvent({
        event: 'claude-transcript',
        matched: true,
        insider: WIRE_EMAILS.admin,
        exitCode: 1,
        attempt: 3,
        failed: true,
      });
      const facts = async (email: string) =>
        (await dashboard(email)).json<{ transcripts: unknown }>().transcripts;
      expect(await facts(WIRE_EMAILS.scoped)).toEqual({
        folder: `/j/claude/${WIRE_EMAILS.scoped}/`,
        lastAt: expect.any(String) as unknown,
        lastFailed: false,
      });
      expect(await facts(WIRE_EMAILS.admin)).toEqual({
        folder: `/j/claude/${WIRE_EMAILS.admin}/`,
        lastAt: expect.any(String) as unknown,
        lastFailed: true,
      });
    } finally {
      config.claude = prior;
    }
  });

  it('names retired settings in the config to an insider without scopes only (Decision 215)', async () => {
    const told = async (email: string) =>
      (await dashboard(email)).json<{ deprecatedSettings?: unknown }>()
        .deprecatedSettings;
    expect(await told(WIRE_EMAILS.admin)).toBeUndefined();
    patchConfig({ mcp: { scopes: { deny: ['/j/**'] } } });
    try {
      expect(await told(WIRE_EMAILS.admin)).toEqual([
        {
          key: 'mcp.scopes',
          reason: expect.stringContaining('no longer limits') as unknown,
        },
      ]);
      expect(await told(WIRE_EMAILS.scoped)).toBeUndefined();
    } finally {
      mcp.apply();
    }
  });

  it("says why the config file can't be loaded to an insider without scopes only (#402)", async () => {
    const told = async (email: string) =>
      (await dashboard(email)).json<{ configError?: unknown }>().configError;
    expect(await told(WIRE_EMAILS.admin)).toBeUndefined();
    fs.writeFileSync(getConfig().configPath, '[]');
    try {
      expect(reloadConfig()).toBeInstanceOf(Error);
      expect(await told(WIRE_EMAILS.admin)).toEqual({
        message: 'Not a JSON object',
        at: expect.any(String) as unknown,
      });
      expect(await told(WIRE_EMAILS.scoped)).toBeUndefined();
    } finally {
      mcp.apply();
    }
  });

  it('refuses the dashboard to an MCP key', async () => {
    const res = await mcp.wire.app.inject({
      method: 'GET',
      url: '/api/claude',
      headers: { authorization: `Bearer ${MCP_KEYS.admin}` },
    });
    expect(res.statusCode).toBe(403);
  });

  it('carries the claude object in /status and server_status', async () => {
    const status = (await get('/status')).json<{ claude: unknown }>();
    expect(claudeStatusSchema.parse(status.claude)).toEqual(plugin.status());
    expect((await serverStatus()).claude).toEqual(plugin.status());
  });
});

describe('with no plugin', () => {
  beforeAll(() => {
    setClaudePlugin(undefined);
  });

  it.each(['/claude/marketplace.json', '/claude/jeeves-skills-0.1.0.zip'])(
    'answers 404 at %s',
    async (url) => {
      const res = await get(url);
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({
        message: 'This instance serves no Claude plugin.',
      });
    },
  );

  it('tells the dashboard nothing is served', async () => {
    expect((await dashboard()).json()).toMatchObject({
      served: null,
      error: null,
    });
  });

  it('tells the dashboard why no plugin is served', async () => {
    const error = {
      code: 'missing',
      message: 'No Claude plugin package is installed.',
      at: '2026-12-14T00:00:00.000Z',
    };
    const refused: ClaudePlugin = {
      regenerate: () => Promise.resolve(),
      status: () => undefined,
      marketplace: () => undefined,
      zipPath: () => undefined,
      served: () => undefined,
      lastError: () => error,
    };
    setClaudePlugin(refused);
    try {
      expect((await dashboard()).json()).toMatchObject({ served: null, error });
      // Its message can name the host's paths: an admin's only.
      expect((await dashboard(WIRE_EMAILS.scoped)).json()).toMatchObject({
        error: { ...error, message: null },
      });
    } finally {
      setClaudePlugin(undefined);
    }
  });

  it('carries no claude object', async () => {
    expect((await get('/status')).json()).not.toHaveProperty('claude');
    expect(await serverStatus()).not.toHaveProperty('claude');
  });
});
