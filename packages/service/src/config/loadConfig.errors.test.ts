/**
 * `loadConfig`'s refusals before validation (a file format it doesn't read,
 * a file that isn't JSON), the default config location it reports when no
 * path is given and none exists there, and `isConfigInitialized` across the
 * singleton's life.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspect } from 'node:util';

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

import {
  clearConfig,
  initConfig,
  isConfigInitialized,
  loadConfig,
} from './index.js';
import { VALID_CONFIG, writeConfig } from './loadConfig.testHelpers.js';

/** The directory the module looks in when given no path (`packages/`). */
const DEFAULT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..',
);

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-config-errors-'));
  loadConfigTestConfigRoot = path.join(tmpDir, 'config');
  fs.mkdirSync(loadConfigTestConfigRoot, { recursive: true });
  clearConfig();
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  clearConfig();
});

describe('loadConfig refusals', () => {
  it('refuses a config file in a format other than JSON', () => {
    const file = path.join(tmpDir, 'server.conf');
    fs.writeFileSync(file, JSON.stringify(VALID_CONFIG));
    expect(() => loadConfig(file)).toThrow(
      /^Unsupported config file format: \.conf\nOnly JSON configuration files are supported/u,
    );
  });

  it('reads a file without an extension as JSON', () => {
    const file = path.join(tmpDir, 'serverconfig');
    fs.writeFileSync(file, JSON.stringify(VALID_CONFIG));
    expect(loadConfig(file).port).toBe(9999);
  });

  it('names the file and the parse error for a file that is not JSON', () => {
    const file = path.join(tmpDir, 'broken.json');
    fs.writeFileSync(file, '{ "port": 9999,');
    let failure: unknown;
    try {
      loadConfig(file);
    } catch (error) {
      failure = error;
    }
    const { message } = failure as Error;
    expect(message.startsWith(`Failed to parse config file ${file}: `)).toBe(
      true,
    );
    expect(message.length).toBeGreaterThan(
      `Failed to parse config file ${file}: `.length,
    );
  });

  it('prints none of the text of a file that is not JSON, causes included', () => {
    const file = path.join(tmpDir, 'broken.json');
    fs.writeFileSync(file, '{\n  "sessionSecret": hunter2hunter2hunter2\n}');
    let failure: unknown;
    try {
      loadConfig(file);
    } catch (error) {
      failure = error;
    }
    // What console.error prints of an error, its causes with it.
    const printed = inspect(failure);
    expect(printed).toContain('near line 2');
    expect(printed).not.toContain('unter2');
  });
});

describe('loadConfig without a path', () => {
  it('reports the default location when no config exists there', () => {
    const newPath = path.join(DEFAULT_ROOT, 'jeeves-server', 'config.json');
    const oldPath = path.join(DEFAULT_ROOT, 'jeeves-server.config.json');
    // Neither default location exists in the repository.
    expect(fs.existsSync(newPath) || fs.existsSync(oldPath)).toBe(false);
    expect(() => loadConfig()).toThrow(
      `Configuration file not found: ${newPath}\n`,
    );
  });
});

describe('isConfigInitialized', () => {
  it('is false until initConfig loads a config, and again after clearConfig', () => {
    expect(isConfigInitialized()).toBe(false);
    initConfig(writeConfig(tmpDir, VALID_CONFIG));
    expect(isConfigInitialized()).toBe(true);
    clearConfig();
    expect(isConfigInitialized()).toBe(false);
  });

  it('stays false when initConfig fails', () => {
    expect(() => initConfig(path.join(tmpDir, 'missing.json'))).toThrow(
      'Configuration file not found',
    );
    expect(isConfigInitialized()).toBe(false);
  });
});
