// @vitest-environment node
/**
 * `/mcp`'s texts at runtime (Decision 82; T27): the skill resource, the `server_guide` tool and the `guide` route serve the same guide, raw; and an edited content part reaches the next `initialize`'s instructions, the next resource read and the next tool call with no restart. The rules recipe here gains the guide's platform part (the real `SERVER_RULES` has only bundled parts, which change only with a release), so an edit of the global jeeves' part is visible in both texts.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  INITIALIZE,
  resultOf,
  rpcTo,
  textOf,
} from '@karmaniverous/jeeves/mcp/testing';
import type * as McpContract from '@karmaniverous/jeeves-server-mcp';
import { MCP_SKILL } from '@karmaniverous/jeeves-server-mcp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { getConfig, initConfig } from './config/index.js';
import { serverGuide } from './services/mcpContent.js';
import { bearer, connectMcp } from './testing/mcpClient.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './testing/mcpWire.js';

vi.mock('@karmaniverous/jeeves-server-mcp', async (importOriginal) => {
  const actual = await importOriginal<typeof McpContract>();
  const { packageSource } = await import('@karmaniverous/jeeves/content');
  return {
    ...actual,
    SERVER_RULES: [
      ...actual.SERVER_RULES,
      packageSource('@karmaniverous/jeeves', 'destructiveConfirmation'),
    ],
  };
});

/** A global root of its own (a copy of the fixture), so the test can edit it. */
const globalRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-global-root-'));
fs.cpSync(
  fileURLToPath(new URL('./test/fixtures/global-root', import.meta.url)),
  globalRoot,
  { recursive: true },
);
vi.stubEnv('JEEVES_GLOBAL_ROOT', globalRoot);
const PART = path.join(
  globalRoot,
  '@karmaniverous',
  'jeeves',
  'content',
  'platform',
  'destructive-confirmation.md',
);

const ADMIN = bearer(MCP_KEYS.admin);
const SILENT = { info: () => undefined, warn: () => undefined };
let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

afterAll(async () => {
  await mcp.wire.close();
  fs.rmSync(globalRoot, { recursive: true, force: true });
});

/** The three deliveries of the guide, as an MCP client and HTTP caller get them. */
async function guides() {
  const client = await connectMcp(mcp.wire.app, MCP_KEYS.admin);
  try {
    const resource = await client.readResource({ uri: MCP_SKILL.uri });
    const tool = await client.callTool({ name: 'server_guide', arguments: {} });
    const route = await mcp.wire.app.inject({
      url: '/api/guide',
      headers: ADMIN,
    });
    const [content] = resource.contents;
    return {
      resource: 'text' in content ? content.text : undefined,
      mimeType: content.mimeType,
      tool: textOf(tool),
      route: route.body,
    };
  } finally {
    await client.close();
  }
}

/** The instructions of a new session. */
const instructions = async () =>
  String(
    resultOf(
      await rpcTo(mcp.wire.app, 'initialize', INITIALIZE, { headers: ADMIN }),
    ).instructions,
  );

describe('the guide', () => {
  it('is the same raw Markdown from the skill resource, server_guide and the guide route', async () => {
    const { resource, mimeType, tool, route } = await guides();
    const expected = await serverGuide(SILENT);
    expect(resource).toBe(expected);
    expect(tool).toBe(expected);
    expect(route).toBe(expected);
    expect(mimeType).toBe('text/markdown');
    expect(expected).toContain('# ');
  });

  it('is listed as the skill resource', async () => {
    const client = await connectMcp(mcp.wire.app, MCP_KEYS.admin);
    try {
      const { resources } = await client.listResources();
      expect(resources).toEqual([
        expect.objectContaining({ uri: MCP_SKILL.uri, name: MCP_SKILL.name }),
      ]);
    } finally {
      await client.close();
    }
  });
});

describe('an edited content part', () => {
  it('reaches the next initialize, resource read and call, with no restart', async () => {
    const before = 'The test global root';
    expect(await instructions()).toContain(before);
    expect((await guides()).tool).toContain(before);

    fs.writeFileSync(PART, '## Destructive calls\n\nEDITED-PART: ask first.\n');
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(PART, later, later);

    expect(await instructions()).toContain('EDITED-PART');
    const after = await guides();
    expect(after.resource).toContain('EDITED-PART');
    expect(after.tool).toContain('EDITED-PART');
    expect(after.route).toContain('EDITED-PART');
    expect(after.tool).not.toContain(before);
  });
});

describe('the instance', () => {
  it("opens the instructions with the instance's name and public host", async () => {
    expect((await instructions()).split('\n')[0]).toBe(
      'This connector is Wire (wire.test).',
    );
  });

  it('ends every delivery of the guide with the orientation file, read on every call', async () => {
    const { configPath } = getConfig();
    const original = fs.readFileSync(configPath, 'utf8');
    const orientation = path.join(globalRoot, 'orientation.md');
    fs.writeFileSync(orientation, 'ORIENTATION-ONE');
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        ...(JSON.parse(original) as object),
        claude: { orientationFile: orientation },
      }),
    );
    initConfig(configPath);
    try {
      const first = await guides();
      for (const text of [first.resource, first.tool, first.route])
        expect(
          text?.trimEnd().endsWith('## This instance\n\nORIENTATION-ONE'),
        ).toBe(true);
      fs.writeFileSync(orientation, 'ORIENTATION-TWO');
      expect((await guides()).tool).toContain('ORIENTATION-TWO');
    } finally {
      fs.writeFileSync(configPath, original);
      initConfig(configPath);
    }
    expect((await guides()).tool).not.toContain('This instance');
  });
});
