import fs from 'node:fs';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { configLoadError, getConfig } from './config/index.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import {
  jsonBody,
  MCP_KEYS,
  type McpWire,
  startMcpWire,
} from './testing/mcpWire.js';
import { writeInsiderSeedToConfig } from './util/configPersist.js';
import { sha256Of } from './util/fileSha256.js';

let mcp: McpWire;

beforeAll(async () => {
  mcp = await startMcpWire();
});

beforeEach(() => {
  mcp.apply();
});

afterAll(async () => {
  await mcp.wire.close();
});

const AUTH = { authorization: `Bearer ${MCP_KEYS.admin}` };

/** The reply fields these tests read. */
interface Reply {
  code: string;
  sha256: string;
  config: { loaded: false; error: string };
}

const configText = () => fs.readFileSync(getConfig().configPath, 'utf8');

/** Replace the first `from` in the file's current text. */
interface Change {
  url?: string;
  from: string;
  to: string;
  over?: string;
}

/** The file's text with the change made. */
const textWith = ({ from, to }: Change): string =>
  configText().replace(from, to);

const sent = async (options: {
  method: 'PUT' | 'POST';
  url: string;
  headers?: Record<string, string>;
  payload: object | Buffer;
}) => {
  const res = await mcp.wire.app.inject({
    ...options,
    headers: { ...AUTH, ...options.headers },
  });
  return { status: res.statusCode, body: jsonBody<Reply>(res) };
};

/** Each route that writes an existing file. */
const WRITERS: [string, (change: Change) => ReturnType<typeof sent>][] = [
  [
    'fileWrite',
    (change) =>
      sent({
        method: 'PUT',
        url: `/api/file${change.url ?? mcp.configUrl}`,
        payload: {
          content: textWith(change),
          expectedSha256: change.over ?? sha256Of(configText()),
        },
      }),
  ],
  [
    'fileEdit',
    (change) =>
      sent({
        method: 'POST',
        url: `/api/edit-file${change.url ?? mcp.configUrl}`,
        payload: {
          edits: [{ oldText: change.from, newText: change.to }],
          expectedSha256: change.over ?? sha256Of(configText()),
        },
      }),
  ],
  [
    'a replacing upload',
    (change) =>
      sent({
        method: 'PUT',
        url: `/api/upload${change.url ?? mcp.configUrl}?replace=1&expectedSha256=${change.over ?? sha256Of(configText())}`,
        headers: { 'content-type': 'application/octet-stream' },
        payload: Buffer.from(textWith(change)),
      }),
  ],
];

const VALID = { from: '"Wire"', to: '"Edited"' };
const INVALID = { from: '"port": ', to: '"port": -' };

describe.each(WRITERS)('%s on the config file', (_name, write) => {
  it(
    "writes one that can't be loaded, keeps the settings and says why; the repair loads",
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A config that was saved but cannot be loaded is reported as working.',
      },
    },
    async () => {
      const { port } = getConfig();
      const good = configText();
      const { status, body } = await write(INVALID);
      expect(status).toBe(200);
      expect(configText()).toBe(good.replace(INVALID.from, INVALID.to));
      expect(body.sha256).toBe(sha256Of(configText()));
      expect(body.config).toEqual({
        loaded: false,
        error: expect.stringMatching(
          /^Invalid configuration:\n {2}- port: /,
        ) as unknown,
      });
      expect(getConfig().port).toBe(port);
      expect(configLoadError()?.message).toBe(body.config?.error);

      const repaired = await write({ from: INVALID.to, to: INVALID.from });
      expect(repaired.status).toBe(200);
      expect(repaired.body).not.toHaveProperty('config');
      expect(configLoadError()).toBeUndefined();
    },
  );

  it(
    "can't undo a key rotation made since it read the file",
    {
      meta: {
        harm: 'access',
        catches:
          'An edit of the config brings back a key that was replaced meanwhile.',
      },
    },
    async () => {
      const read = sha256Of(configText());
      await writeInsiderSeedToConfig(WIRE_EMAILS.admin, 'rotated-seed', 't');
      const { status, body } = await write({ ...VALID, over: read });
      expect([status, body.code]).toEqual([409, 'SERVER_CONFLICT']);
      expect(configText()).toContain('rotated-seed');
    },
  );
});
