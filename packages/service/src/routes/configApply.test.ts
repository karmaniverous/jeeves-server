import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { init, resetInit } from '@karmaniverous/jeeves';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { clearConfig, initConfig } from '../config/index.js';
import { catalogRoutes } from '../testing/catalogRoutes.js';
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

  it(
    'merges nested objects instead of replacing them',
    {
      meta: {
        harm: 'data-loss',
        catches: 'Changing one setting removes the ones beside it.',
      },
    },
    async () => {
      const res = await apply({
        patch: { keys: { secondary: 'c'.repeat(64) } },
      });

      expect(res.statusCode).toBe(200);
      expect(readConfigFile().keys).toEqual({
        ...VALID_CONFIG.keys,
        secondary: 'c'.repeat(64),
      });
    },
  );

  it(
    'returns 400 and leaves the file untouched when the merge is invalid',
    {
      meta: {
        harm: 'outage',
        catches:
          'A config that is not valid is saved, so the server does not start again.',
      },
    },
    async () => {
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
    },
  );
});
