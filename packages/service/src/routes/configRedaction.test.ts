import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { init, resetInit } from '@karmaniverous/jeeves';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { clearConfig, initConfig } from '../config/index.js';
import { catalogRoutes } from '../testing/catalogRoutes.js';
import { standardServerHandlers } from './standard.js';

const SECRETS = {
  key: 'k'.repeat(64),
  objectKey: 'o'.repeat(64),
  seed: 's'.repeat(64),
  mcpSeed: 'm'.repeat(64),
  session: 'session-secret-value',
  slice: 'c'.repeat(64),
  watcher: 'watcher-key-value',
  google: 'google-client-secret',
  smtp: 'smtps://user:pass@smtp.example.com:465',
  handmade: 'h'.repeat(64),
};

const CONFIG = {
  chromePath: '/usr/bin/chromium',
  publicUrl: 'https://jeeves.example.com',
  auth: {
    modes: ['keys', 'google', 'email'],
    sessionSecret: SECRETS.session,
    google: { clientId: 'client-id', clientSecret: SECRETS.google },
    email: { smtpUrl: SECRETS.smtp, fromAddress: 'jeeves@example.com' },
  },
  keys: { primary: SECRETS.key, scoped: { key: SECRETS.objectKey } },
  insiders: {
    'ann@example.com': { seed: SECRETS.seed, mcpSeed: SECRETS.mcpSeed },
  },
  watcherApiKey: SECRETS.watcher,
  consumers: {
    'jeeves-server-openclaw': { key: SECRETS.slice, $secrets: ['key'] },
    // Written by hand, without $secrets: its key is a machine key all the same.
    handmade: { key: SECRETS.handmade },
  },
};

let tmpDir: string;
let configPath: string;
let app: FastifyInstance;

beforeEach(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-config-redact-'));
  configPath = path.join(tmpDir, 'jeeves-server', 'config.json');
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(CONFIG, null, 2));
  init({ workspacePath: tmpDir, configRoot: path.join(tmpDir, 'root') });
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

/** Whether `text` carries any secret. */
const leaks = (text: string) =>
  Object.values(SECRETS).filter((secret) => text.includes(secret));

describe('GET /config', () => {
  it(
    'redacts every secret, the consumer slice key included',
    {
      meta: {
        harm: 'secrets',
        catches: 'The config that is shown holds a password or a key.',
      },
    },
    async () => {
      const res = await app.inject({ method: 'GET', url: '/config' });
      expect(res.statusCode).toBe(200);
      expect(leaks(res.body)).toEqual([]);
      expect(res.json()).toMatchObject({
        consumers: {
          'jeeves-server-openclaw': { key: '[REDACTED]', $secrets: ['key'] },
          handmade: { key: '[REDACTED]' },
        },
      });
    },
  );

  it.each(['$', '$..seed', '$..key', '$.consumers', '$.resolvedKeys[*]'])(
    'never reaches a secret through ?path=%s',
    {
      meta: {
        harm: 'secrets',
        catches:
          'A question for one part of the config gets around the hiding of its secrets.',
      },
    },
    async (query) => {
      const res = await app.inject({
        method: 'GET',
        url: `/config?path=${encodeURIComponent(query)}`,
      });
      expect(res.statusCode).toBe(200);
      expect(leaks(res.body)).toEqual([]);
    },
  );
});

describe('POST /config/apply', () => {
  const apply = (patch: object, replace = false) =>
    app.inject({
      method: 'POST',
      url: '/config/apply',
      payload: { patch, ...(replace ? { replace } : {}) },
    });

  it.each<[string, object]>([
    ['a plain key seed', { keys: { primary: '[REDACTED]' } }],
    ['an object key', { keys: { scoped: { key: '[REDACTED]' } } }],
    [
      'an insider seed',
      { insiders: { 'ann@example.com': { seed: '[REDACTED]' } } },
    ],
    [
      'an MCP seed',
      { insiders: { 'ann@example.com': { mcpSeed: '[REDACTED]' } } },
    ],
    ['the session secret', { auth: { sessionSecret: '[REDACTED]' } }],
    [
      'the Google client secret',
      { auth: { google: { clientSecret: '[REDACTED]' } } },
    ],
    ['the SMTP URL', { auth: { email: { smtpUrl: '[REDACTED]' } } }],
    ['the watcher key', { watcherApiKey: '[REDACTED]' }],
    [
      'a consumer slice secret',
      { consumers: { 'jeeves-server-openclaw': { key: '[REDACTED]' } } },
    ],
    [
      'the key of a slice without $secrets',
      { consumers: { handmade: { key: '[REDACTED]' } } },
    ],
  ])(
    'refuses the marker written back at %s, writing nothing',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Saving the config as it is shown replaces every secret by the text that hides it.',
      },
    },
    async (_, patch) => {
      const before = fs.readFileSync(configPath, 'utf8');
      const res = await apply(patch);
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({
        code: 'JEEVES_CONFIG_REDACTED_WRITE',
      });
      expect(fs.readFileSync(configPath, 'utf8')).toBe(before);
    },
  );

  it(
    'refuses a whole redacted config sent back with replace',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Sending the whole config back as it is shown replaces every secret by the text that hides it.',
      },
    },
    async () => {
      const current = (await app.inject({ method: 'GET', url: '/config' }))
        .body;
      expect(current).toContain('[REDACTED]');
      const before = fs.readFileSync(configPath, 'utf8');
      const res = await apply(
        { ...CONFIG, keys: { primary: '[REDACTED]' } },
        true,
      );
      expect(res.json()).toMatchObject({
        code: 'JEEVES_CONFIG_REDACTED_WRITE',
      });
      expect(fs.readFileSync(configPath, 'utf8')).toBe(before);
    },
  );
});
