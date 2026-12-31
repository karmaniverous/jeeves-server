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

import { getConfig } from '../config/index.js';
import { loadConfig } from '../config/loadConfig.js';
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

describe('scopes that do not do what they seem to', () => {
  it(
    'are named by config validate, and a deny without effect at the start too',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A deny on /runner in a named scope is ignored without a word, or someone who may read the config file, and so act as anyone, is not noticed.',
      },
    },
    async () => {
      const people = {
        named: { scopes: 'closed' },
        inside: { scopes: { deny: ['/event'] } },
        wide: { scopes: 'nothing' },
        own: { scopes: 'closed', deny: ['/runner'] },
        reader: { scopes: [{ path: '/**', level: 'read' }] },
        full: { scopes: ['/**'] },
      };
      const base = JSON.parse(
        fs.readFileSync(getConfig().configPath, 'utf8'),
      ) as { keys: object };
      const file = writeJson('scopes.json', {
        ...base,
        roots: { tmp: tmpDir },
        keys: { main: 'seed' },
        scopes: {
          closed: {
            deny: [{ path: '/runner/**', level: 'write' }, '/tmp/**'],
          },
          nothing: { deny: ['/**'] },
        },
        insiders: Object.fromEntries(
          Object.entries(people).map(([name, entry]) => [
            `${name}@cli.test`,
            entry,
          ]),
        ),
        outsiderPolicy: undefined,
      });
      const warn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined);
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      const warnings = () => {
        const lines = warn.mock.calls.map(([line]) => String(line));
        warn.mockClear();
        return lines.sort();
      };
      try {
        await createServerCli().parseAsync(['config', 'validate', '-c', file], {
          from: 'user',
        });
        const atStart: unknown[] = [
          expect.stringMatching(/"\/event" inside "scopes" .*inside@cli\.test/),
          expect.stringMatching(
            /"\/runner\/\*\*".* named scope "closed" .*named@cli\.test/,
          ),
        ];
        expect(warnings()).toEqual([
          ...atStart,
          expect.stringMatching(/reader@cli\.test give read, and no more/),
        ]);
        loadConfig(file);
        expect(warnings()).toEqual(atStart);
      } finally {
        warn.mockRestore();
        log.mockRestore();
      }
    },
  );
});
