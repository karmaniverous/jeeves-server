/**
 * Tests for POST /config/apply: patches merge into the runtime config file.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { init, resetInit, withFileLock } from '@karmaniverous/jeeves';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { clearConfig, getConfig, initConfig } from '../config/index.js';
import { catalogRoutes } from '../testing/catalogRoutes.js';
import { redactApplyResult, sanitizeConfig } from './config.js';
import { standardServerHandlers } from './standard.js';

const VALID_CONFIG = {
  port: 9999,
  chromePath: '/usr/bin/chromium',
  auth: { modes: ['keys'] },
  keys: {
    primary: 'a'.repeat(64),
    _internal: 'b'.repeat(64),
  },
  events: {},
};

describe('POST /config/apply', () => {
  let tmpDir: string;
  let configPath: string;
  let derivedPath: string;
  let app: FastifyInstance;

  const readConfigFile = (): Record<string, unknown> =>
    JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<string, unknown>;

  const apply = (body: unknown) =>
    app.inject({
      method: 'POST',
      url: '/config/apply',
      payload: body as object,
    });

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-config-apply-'));
    // Runtime config (--config) lives outside the core-derived location.
    configPath = path.join(tmpDir, 'runtime', 'jeeves-server', 'config.json');
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(VALID_CONFIG, null, 2));

    // Core configRoot points elsewhere (e.g. the './config' fallback).
    const configRoot = path.join(tmpDir, 'core-root');
    derivedPath = path.join(configRoot, 'jeeves-server', 'config.json');
    init({ workspacePath: tmpDir, configRoot });

    initConfig(configPath);
    app = Fastify();
    const { config, configApply } = standardServerHandlers();
    await app.register(catalogRoutes({ config, configApply }));
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    clearConfig();
    resetInit();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('deep-merges a partial patch into the runtime config file', async () => {
    const res = await apply({ patch: { port: 4321 } });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ applied: true });

    const written = readConfigFile();
    expect(written.port).toBe(4321);
    expect(written.chromePath).toBe(VALID_CONFIG.chromePath);
    expect(written.keys).toEqual(VALID_CONFIG.keys);
    expect(fs.existsSync(derivedPath)).toBe(false);

    // onConfigApply hot-reloads the singleton from the same file.
    expect(getConfig().port).toBe(4321);
  });

  it('redacts the config it returns like GET /config (Decision 11)', async () => {
    const res = await apply({ patch: { port: 4321 } });

    expect(res.statusCode).toBe(200);
    const { config } = res.json<{
      config: { port: number; resolvedKeys: { name: string; seed: string }[] };
    }>();
    expect(config).toEqual(
      JSON.parse(JSON.stringify(sanitizeConfig(getConfig()))),
    );
    expect(config.port).toBe(4321);
    expect(config.resolvedKeys.map((k) => k.seed)).toEqual([
      '[REDACTED]',
      '[REDACTED]',
    ]);
    expect(res.body).not.toContain('a'.repeat(64));
    expect(res.body).not.toContain('b'.repeat(64));
  });

  it('names the settings that wait for a restart, and only then (#402)', async () => {
    const live = await apply({ patch: { maxZipSizeMb: 7 } });
    expect(live.json()).not.toHaveProperty('restartRequired');
    const res = await apply({
      patch: { port: 4321, logging: { level: 'debug' } },
    });
    expect(res.json()).toMatchObject({
      applied: true,
      restartRequired: ['port', 'logging.level'],
    });
  });

  it('puts event routes, claude and raw into effect at once (#402)', async () => {
    const res = await apply({
      patch: {
        events: { added: { schema: { type: 'object' }, cmd: 'true' } },
        claude: { description: 'Applied' },
        raw: { trustedPaths: ['/j/**'] },
      },
    });
    expect(res.json()).not.toHaveProperty('restartRequired');
    expect(Object.keys(getConfig().events)).toEqual(['added']);
    expect(getConfig().claude?.description).toBe('Applied');
    expect(getConfig().raw?.trustedPaths).toEqual(['/j/**']);
  });

  it('passes a failure through unredacted', () => {
    const failure = { status: 400, body: { message: 'bad' } };
    expect(redactApplyResult(failure)).toBe(failure);
    const noConfig = { status: 200, body: { applied: true } };
    expect(redactApplyResult(noConfig)).toBe(noConfig);
  });

  it('merges nested objects instead of replacing them', async () => {
    const res = await apply({
      patch: { keys: { secondary: 'c'.repeat(64) } },
    });

    expect(res.statusCode).toBe(200);
    expect(readConfigFile().keys).toEqual({
      ...VALID_CONFIG.keys,
      secondary: 'c'.repeat(64),
    });
  });

  it('returns 400 and leaves the file untouched when the merge is invalid', async () => {
    const before = fs.readFileSync(configPath, 'utf8');

    const res = await apply({ patch: { port: 'not-a-port' } });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({
      statusCode: 400,
      code: 'JEEVES_CONFIG_INVALID',
      error: 'Bad Request',
      message:
        'Config validation failed: port: Invalid input: expected number, received string',
    });
    expect(fs.readFileSync(configPath, 'utf8')).toBe(before);
  });

  it('answers 409 and writes nothing while another config write holds the lock (T7)', async () => {
    const before = fs.readFileSync(configPath, 'utf8');
    let res: Awaited<ReturnType<typeof apply>> | undefined;
    await withFileLock(configPath, async () => {
      res = await apply({ patch: { port: 4321 } });
    });

    expect(res?.statusCode).toBe(409);
    expect(res?.json()).toMatchObject({ code: 'SERVER_CONFLICT' });
    expect(fs.readFileSync(configPath, 'utf8')).toBe(before);
    // Released: the next apply goes through.
    expect((await apply({ patch: { port: 4321 } })).statusCode).toBe(200);
  });

  it.each([
    [
      'that is not JSON by its line, never its text',
      () => {
        fs.writeFileSync(configPath, '{\n  "secret": hunter2hunter2hunter2\n}');
      },
      'near line 2',
    ],
    [
      'that cannot be read with the reason',
      () => {
        fs.rmSync(configPath);
        fs.mkdirSync(configPath);
      },
      'EISDIR',
    ],
  ])('logs a file %s', async (_what, spoil, reason) => {
    const lines: string[] = [];
    const logged = Fastify({
      logger: { stream: { write: (line: string) => void lines.push(line) } },
    });
    const { configApply } = standardServerHandlers();
    await logged.register(catalogRoutes({ configApply }));
    spoil();
    const res = await logged.inject({
      method: 'POST',
      url: '/config/apply',
      payload: { patch: { port: 4321 } },
    });
    await logged.close();
    expect(res.statusCode).toBe(500);
    const log = lines.join('');
    expect(log).toContain(reason);
    expect(log).not.toContain('unter2');
  });

  it('validates replace: true against the full schema', async () => {
    const res = await apply({ patch: { port: 4321 }, replace: true });

    expect(res.statusCode).toBe(400);
    expect(readConfigFile().port).toBe(VALID_CONFIG.port);
  });
});
