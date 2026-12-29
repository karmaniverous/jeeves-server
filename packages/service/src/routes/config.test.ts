import { describe, expect, it } from 'vitest';

import type { RuntimeConfig } from '../config/types.js';
import { DEFAULT_RUNTIME_LIMITS } from '../testing/configDefaults.js';
import { sanitizeConfig } from './config.js';

/** Minimal RuntimeConfig fixture with sensitive fields populated. */
function makeConfig(overrides: Partial<RuntimeConfig> = {}): RuntimeConfig {
  return {
    ...DEFAULT_RUNTIME_LIMITS,
    port: 1934,
    eventTimeoutMs: 30_000,
    eventLogPurgeMs: 604_800_000,
    maxZipSizeMb: 100,
    chromePath: '/usr/bin/chromium',
    plantuml: { servers: [] },
    outsiderPolicy: null,
    events: {},
    authModes: ['keys'],
    resolvedKeys: [
      {
        name: 'primary',
        seed: 'secret-key-seed-abc',
        scopes: null,
      },
    ],
    resolvedInsiders: [
      {
        email: 'jason@example.com',
        seed: 'secret-insider-seed-xyz',
        scopes: null,
        keyCreatedAt: '2026-01-01T00:00:00Z',
      },
    ],
    googleAuth: {
      clientId: 'public-client-id',
      clientSecret: 'super-secret-oauth-secret',
    },
    sessionSecret: 'session-hmac-secret',
    internalInsiderKey: 'internal-key-seed',
    oauth: null,
    go: {},
    configPath: '/etc/jeeves-server.config.json',
    eventQueuePath: '/var/queue.jsonl',
    eventQueueCursorPath: '/var/cursor.json',
    eventLogPath: '/var/event-log.jsonl',
    eventQueueConcurrency: 3,
    trustProxyHeaders: false,
    ...overrides,
  };
}

describe('sanitizeConfig', () => {
  it(
    'never leaks raw secret values',
    {
      meta: {
        harm: 'secrets',
        catches: "A secret in one of the config's less common places is shown.",
      },
    },
    () => {
      const config = makeConfig();
      const json = JSON.stringify(sanitizeConfig(config));
      expect(json).not.toContain('secret-key-seed-abc');
      expect(json).not.toContain('secret-insider-seed-xyz');
      expect(json).not.toContain('super-secret-oauth-secret');
      expect(json).not.toContain('session-hmac-secret');
      expect(json).not.toContain('internal-key-seed');
    },
  );
});
