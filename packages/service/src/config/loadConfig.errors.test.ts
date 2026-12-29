import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

import { clearConfig, loadConfig } from './index.js';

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
  it(
    'prints none of the text of a file that is not JSON, causes included',
    {
      meta: {
        harm: 'secrets',
        catches:
          'The message about a broken config file quotes a part of it, which can be a password.',
      },
    },
    () => {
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
    },
  );
});
