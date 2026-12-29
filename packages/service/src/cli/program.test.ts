import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { startWireApp, type WireApp } from '../test/wire/wireApp.js';
import { createServerCli, KEY_ENV_VAR } from './program.js';

let wire: WireApp;
let port: string;
let tmpDir: string;

beforeAll(async () => {
  wire = await startWireApp();
  await wire.app.listen({ host: '127.0.0.1', port: 0 });
  const address = wire.app.server.address();
  port = String(typeof address === 'object' && address ? address.port : 0);
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-cli-api-'));
});

afterAll(async () => {
  await wire.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

beforeEach(() => {
  wire.reset();
  vi.stubEnv(KEY_ENV_VAR, '');
});

afterEach(() => {
  process.exitCode = undefined;
  vi.unstubAllEnvs();
});

/**
 * Run the CLI in-process.
 *
 * @param args - Arguments after the program name.
 * @returns What it printed and its exit code.
 */
async function cli(...args: string[]) {
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await createServerCli().parseAsync([...args, '--port', port], {
    from: 'user',
  });
  const text = (spy: typeof log) =>
    spy.mock.calls.map((c) => c.join(' ')).join('\n');
  const result = {
    stdout: text(log),
    stderr: text(error),
    exitCode: process.exitCode,
  };
  log.mockRestore();
  error.mockRestore();
  return result;
}

/**
 * Write a file in the temp directory.
 *
 * @param name - File name.
 * @param content - JSON content.
 * @returns Its path.
 */
function writeJson(name: string, content: unknown): string {
  const file = path.join(tmpDir, name);
  fs.writeFileSync(file, JSON.stringify(content));
  return file;
}

describe('config apply', () => {
  it(
    'fails without a key, with the hint',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A config change that was refused ends with exit code 0, so the script that sent it goes on.',
      },
    },
    async () => {
      const patch = writeJson('patch.json', { eventTimeoutMs: 1000 });
      const { stderr, exitCode } = await cli('config', 'apply', '-f', patch);
      expect(exitCode).toBe(1);
      expect(stderr).toMatch(
        /^Config apply failed: HTTP 401 SERVER_UNAUTHORIZED: /,
      );
      expect(stderr).toContain(KEY_ENV_VAR);
    },
  );
});
