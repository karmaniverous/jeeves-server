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

describe('loadConfig', () => {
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
    'rejects undefined named scope references',
    {
      meta: {
        harm: 'access',
        catches:
          'A misspelt name of a rule is ignored, so a person gets other access than was meant.',
      },
    },
    () => {
      const configPath = writeConfig(tmpDir, {
        ...VALID_CONFIG,
        scopes: { restricted: { allow: ['/**'], deny: ['/secret'] } },
        insiders: {
          'a@example.com': { scopes: 'restricted' },
          'b@example.com': { scopes: 'missing' },
        },
      });

      expect(() => loadConfig(configPath)).toThrow(
        'Scope "missing" is not defined',
      );
    },
  );
});
