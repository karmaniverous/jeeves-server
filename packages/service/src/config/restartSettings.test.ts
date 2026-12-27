/**
 * The settings read only at start: each is named when its value changes, a default written out or a feature turned off is not, and the setup guide lists every one.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { VALID_CONFIG } from './loadConfig.testHelpers.js';
import { buildRuntimeConfig } from './resolve.js';
import { RESTART_SETTING_KEYS, restartSettingsOf } from './restartSettings.js';
import { jeevesConfigSchema } from './schema.js';

/** Everything the authorization server and email sign-in need. */
const PUBLIC = {
  publicUrl: 'https://x.example.com',
  auth: { modes: ['keys'], sessionSecret: 's'.repeat(32) },
};
const EMAIL = {
  ...PUBLIC,
  auth: {
    ...PUBLIC.auth,
    modes: ['keys', 'email'],
    email: { smtpUrl: 'smtp://a.test', fromAddress: 'a@x.test' },
  },
};

const runtime = (patch: object) =>
  buildRuntimeConfig(
    jeevesConfigSchema.parse({ ...VALID_CONFIG, ...patch }),
    '/srv',
    '/srv/config.json',
  );

/** What a change from one config to another leaves waiting. */
const changed = (from: object, to: object): string[] =>
  restartSettingsOf(runtime(from), runtime(to));

const server = (settings: object) => ({
  ...PUBLIC,
  authorizationServer: { enabled: true, grantDir: '/g', ...settings },
});

/** One change for each setting. */
const CHANGES: Record<string, [from: object, to: object]> = {
  port: [{}, { port: 1 }],
  'logging.level': [{}, { logging: { level: 'debug' } }],
  'logging.file': [{ logging: { file: '/l' } }, {}],
  'logging.rotation': [
    { logging: { file: '/l' } },
    { logging: { file: '/l', rotation: false } },
  ],
  diagramCachePath: [{}, { diagramCachePath: '/d' }],
  exportCachePath: [{}, { exportCachePath: '/e' }],
  eventQueue: [{}, { eventQueue: '/q.jsonl' }],
  'diagrams.render.maxConcurrent': [
    {},
    { diagrams: { render: { maxConcurrent: 1 } } },
  ],
  'mcp.maxTextBytes': [{}, { mcp: { maxTextBytes: 1 } }],
  'mcp.maxImageBytes': [{}, { mcp: { maxImageBytes: 1 } }],
  'mcp.allowedOrigins': [{}, { mcp: { allowedOrigins: ['a.test'] } }],
  'files.createBase64MaxBytes': [{}, { files: { createBase64MaxBytes: 1 } }],
  'auth.email.smtpUrl': [PUBLIC, EMAIL],
  authorizationServer: [PUBLIC, server({})],
  'claude.jeevesDir': [{}, { claude: { jeevesDir: '/j' } }],
  'claude.pluginDir': [{ claude: { pluginDir: '/p' } }, {}],
  'claude.toolsDir': [{}, { claude: { toolsDir: '/t' } }],
};

describe('restartSettingsOf', () => {
  it.each(RESTART_SETTING_KEYS)('names %s, alone, when it changes', (key) => {
    const [from, to] = CHANGES[key];
    expect(changed(from, to)).toEqual([key]);
  });

  it('names nothing for the settings of issue #402, which load at once', () => {
    expect(
      changed(
        {},
        {
          events: { a: { schema: { type: 'object' }, cmd: 'true' } },
          raw: { trustedPaths: ['/j/**'] },
          claude: { description: 'What it holds' },
        },
      ),
    ).toEqual([]);
  });

  it('names nothing when a default is written out', () => {
    expect(
      changed(
        {},
        { logging: { level: 'info' }, diagramCachePath: '.diagram-cache' },
      ),
    ).toEqual([]);
  });

  it('names nothing when a feature is turned off, or another of its settings changes', () => {
    expect(changed(EMAIL, PUBLIC)).toEqual([]);
    expect(changed(server({}), server({ enabled: false }))).toEqual([]);
    expect(changed(server({}), server({ grantIdleDays: 3 }))).toEqual([]);
    expect(changed(server({}), server({ grantDir: '/h' }))).toEqual([
      'authorizationServer',
    ]);
  });
});

it('the setup guide lists every one of them, and no other', () => {
  const guide = fs.readFileSync(
    path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../guides/setup.md',
    ),
    'utf8',
  );
  const section = /### What needs a restart\n([\s\S]*?)\n##/.exec(guide)?.[1];
  const listed = [...(section ?? '').matchAll(/^\| `([^`]+)` \|/gm)];
  expect(listed.map(([, key]) => key)).toEqual(RESTART_SETTING_KEYS);
});
