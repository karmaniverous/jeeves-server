/**
 * Writing the server's own config file through the file routes (3.22 Design 8, Decision 223), through the real app: a valid file is loaded at once; one that can't be loaded is written and the reply says why while the running server keeps its settings; the write holds the config's lock, so it can't undo a key rotation, and is logged. A link to the file counts as the file.
 */

import fs from 'node:fs';
import path from 'node:path';

import { withFileLock } from '@karmaniverous/jeeves';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { configLoadError, getConfig, reloadConfig } from './config/index.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import {
  jsonBody,
  MCP_KEYS,
  type McpWire,
  startMcpWire,
} from './testing/mcpWire.js';
import { sessionOf } from './testing/oauth2Client.js';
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
  it('loads a valid change at once, and says nothing of the config', async () => {
    const { status, body } = await write(VALID);
    expect(status).toBe(200);
    expect(body).not.toHaveProperty('config');
    expect(getConfig().branding?.name).toBe('Edited');
  });

  it("writes one that can't be loaded, keeps the settings and says why; the repair loads", async () => {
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
  });

  it('answers 409 and writes nothing while another write holds the lock', async () => {
    const before = configText();
    let during: Awaited<ReturnType<typeof write>> | undefined;
    await withFileLock(getConfig().configPath, async () => {
      during = await write(VALID);
    });
    expect([during?.status, during?.body.code]).toEqual([
      409,
      'SERVER_CONFLICT',
    ]);
    expect(configText()).toBe(before);
    expect((await write(VALID)).status).toBe(200);
  });

  it("can't undo a key rotation made since it read the file", async () => {
    const read = sha256Of(configText());
    await writeInsiderSeedToConfig(WIRE_EMAILS.admin, 'rotated-seed', 't');
    const { status, body } = await write({ ...VALID, over: read });
    expect([status, body.code]).toEqual([409, 'SERVER_CONFLICT']);
    expect(configText()).toContain('rotated-seed');
  });

  it.skipIf(process.platform === 'win32')(
    // Making a link to a file takes a privilege on Windows.
    'takes a link to the file for the file',
    async () => {
      const link = path.join(path.dirname(getConfig().configPath), 'link.json');
      fs.symlinkSync(getConfig().configPath, link);
      const url = `${mcp.configDirUrl}/link.json`;
      try {
        let during: Awaited<ReturnType<typeof write>> | undefined;
        await withFileLock(getConfig().configPath, async () => {
          during = await write({ ...VALID, url });
        });
        expect(during?.status).toBe(409);
        expect((await write({ ...VALID, url })).status).toBe(200);
        expect(getConfig().branding?.name).toBe('Edited');
      } finally {
        fs.rmSync(link);
      }
    },
  );
});

it('logs how the config loaded: refused, or waiting for a restart', async () => {
  const { log } = mcp.wire.app;
  const warn = vi.fn();
  const child = vi
    .spyOn(log, 'child')
    .mockImplementation(() =>
      Object.assign(Object.create(log) as typeof log, { warn }),
    );
  try {
    const [, write] = WRITERS[0];
    await write(INVALID);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(
        /^The config file changed but can't be loaded.*Invalid configuration/,
      ),
    );
    warn.mockClear();
    await write({ from: INVALID.to, to: '"port": 1' });
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'Settings that wait for a restart: port',
    );
  } finally {
    child.mockRestore();
  }
});

it('the Connect page says why it is not loaded, to an insider without scopes only (#402)', async () => {
  const told = async (role: 'admin' | 'scoped') => {
    const res = await mcp.wire.app.inject({
      url: '/api/claude',
      headers: sessionOf(role),
    });
    expect(res.statusCode).toBe(200);
    return jsonBody<{ configError?: unknown }>(res).configError;
  };
  expect(await told('admin')).toBeUndefined();
  fs.writeFileSync(getConfig().configPath, '[]');
  expect(reloadConfig()).toBeDefined();
  expect(await told('admin')).toEqual({
    message: 'Not a JSON object',
    at: expect.any(String) as unknown,
  });
  expect(await told('scoped')).toBeUndefined();
});

it('a browser session must name the version a fileWrite replaces, too', async () => {
  const read = configText();
  await writeInsiderSeedToConfig(WIRE_EMAILS.admin, 'rotated-seed', 't');
  const res = await mcp.wire.app.inject({
    method: 'PUT',
    url: `/api/file${mcp.configUrl}`,
    headers: sessionOf('admin'),
    payload: { content: read },
  });
  expect(res.statusCode).toBe(400);
  expect(jsonBody<Reply & { message: string }>(res)).toMatchObject({
    code: 'SERVER_INVALID_REQUEST',
    message: expect.stringContaining('expectedSha256') as unknown,
  });
  expect(configText()).toContain('rotated-seed');
});

it('a fileEdit dry run needs no lock and loads nothing', async () => {
  const running = getConfig();
  let status: number | undefined;
  await withFileLock(running.configPath, async () => {
    ({ status } = await sent({
      method: 'POST',
      url: `/api/edit-file${mcp.configUrl}`,
      payload: {
        edits: [{ oldText: VALID.from, newText: VALID.to }],
        expectedSha256: sha256Of(configText()),
        dryRun: true,
      },
    }));
  });
  expect(status).toBe(200);
  expect(getConfig()).toBe(running);
});

it("another file's write neither waits for the config's lock nor reloads", async () => {
  const running = getConfig();
  const file = `/api/file${mcp.wire.rootUrl}/doc.md`;
  const read = await mcp.wire.app.inject({ url: file, headers: AUTH });
  const { content, sha256 } = jsonBody<{ content: string; sha256: string }>(
    read,
  );
  let status: number | undefined;
  await withFileLock(running.configPath, async () => {
    ({ status } = await sent({
      method: 'PUT',
      url: file,
      payload: { content, expectedSha256: sha256 },
    }));
  });
  expect(status).toBe(200);
  expect(getConfig()).toBe(running);
});
