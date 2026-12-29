import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import * as claudePackage from '@karmaniverous/jeeves-server-claude';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { getConfig } from './config/index.js';
import { startDigest } from './services/claude/buildInputs.js';
import {
  type ClaudePlugin,
  setClaudePlugin,
  startClaudePlugin,
} from './services/claude/claudePlugin.js';
import { logEvent } from './services/eventLog.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import { type McpWire, startMcpWire } from './testing/mcpWire.js';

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

/** `claudeDashboard` as an insider's browser session (the admin's by default). */
const dashboard = (email: string = WIRE_EMAILS.admin) =>
  mcp.wire.app.inject({
    method: 'GET',
    url: '/api/claude',
    headers: {
      cookie: `jeeves_session=${createSessionCookie(email, WIRE_SESSION_SECRET)}`,
    },
  });

describe('with a build served', () => {
  beforeAll(() => {
    setClaudePlugin(plugin);
  });

  it(
    'tells each insider only their own transcripts',
    {
      meta: {
        harm: 'access',
        catches: 'A person sees whose conversations others have saved.',
      },
    },
    async () => {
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
    },
  );
});
