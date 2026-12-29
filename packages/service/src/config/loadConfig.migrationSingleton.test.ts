import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock(import('@karmaniverous/jeeves'), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getConfigRoot: () => loadConfigTestConfigRoot,
    SERVER_PORT: 1934 as const,
  };
});

let loadConfigTestConfigRoot = '';

import { clearConfig, loadConfig } from './index.js';
import { VALID_CONFIG, writeConfig } from './loadConfig.testHelpers.js';

describe('deprecated config property migration', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-config-'));
    loadConfigTestConfigRoot = path.join(tmpDir, 'config');
    fs.mkdirSync(loadConfigTestConfigRoot, { recursive: true });
    clearConfig();
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    clearConfig();
  });

  it(
    'loads config with deprecated host, watcherUrl, runnerUrl, metaUrl',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'A server whose config still holds a retired setting does not start after an update.',
      },
    },
    () => {
      const configWithDeprecated = {
        ...VALID_CONFIG,
        host: '0.0.0.0',
        watcherUrl: 'http://localhost:1936',
        runnerUrl: 'http://localhost:1937',
        metaUrl: 'http://localhost:1938',
      };
      const configPath = writeConfig(tmpDir, configWithDeprecated);
      const config = loadConfig(configPath);
      expect(config.port).toBe(9999);
    },
  );

  it(
    'starts with a config that still sets mcp.scopes, warns and keeps it for the notices (Decision 215)',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'A server whose config still sets mcp.scopes does not start after an update.',
      },
    },
    () => {
      const warnSpy = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined);
      try {
        const configPath = writeConfig(tmpDir, {
          ...VALID_CONFIG,
          mcp: { maxTextBytes: 2000, scopes: 'a-scope-nobody-defined' },
        });
        const config = loadConfig(configPath);
        expect(config.mcp).toEqual({
          maxImageBytes: 5 * 1024 * 1024,
          maxTextBytes: 2000,
          allowedOrigins: '*',
        });
        expect(config.deprecatedSettings).toEqual([
          {
            key: 'mcp.scopes',
            reason: expect.stringContaining('no longer limits') as string,
          },
        ]);
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringMatching(
            /"mcp\.scopes" ignored\. .*Remove "mcp\.scopes" from /,
          ),
        );
        const clean = writeConfig(loadConfigTestConfigRoot, VALID_CONFIG);
        expect(loadConfig(clean)).not.toHaveProperty('deprecatedSettings');
      } finally {
        warnSpy.mockRestore();
      }
    },
  );
});
