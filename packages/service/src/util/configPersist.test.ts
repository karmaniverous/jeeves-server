/**
 * The locked config-write helper (T7, next-api.md Event log): a change is
 * written atomically under the file lock, validated first and followed by a
 * reload of the running config; every failure throws, leaves the file as it
 * was and reloads nothing.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ReplaceFile from './replaceFile.js';

const state = vi.hoisted(() => ({
  configPath: '',
  failWrite: false,
  reloads: 0,
}));

vi.mock('../config/index.js', () => ({
  getConfig: () => ({ configPath: state.configPath }),
  resetConfig: () => {
    state.reloads += 1;
  },
}));

vi.mock('./replaceFile.js', async (importOriginal) => {
  const actual = await importOriginal<typeof ReplaceFile>();
  return {
    ...actual,
    replaceFileSync: (file: string, content: string) => {
      if (state.failWrite) throw new Error('disk full');
      actual.replaceFileSync(file, content);
    },
  };
});

const { updateConfigFile, updateInsiderEntry, writeInsiderSeedToConfig } =
  await import('./configPersist.js');

let dir: string;

/** A valid config with these insiders. */
const config = (insiders: Record<string, unknown>) => ({
  chromePath: 'chrome',
  auth: { modes: ['keys'] },
  keys: { primary: '${KEY_PRIMARY}' },
  insiders,
});

/** Write the config file. */
function writeConfig(value: unknown): void {
  fs.writeFileSync(state.configPath, JSON.stringify(value, null, 2));
}

/** The config file's text. */
const fileText = () => fs.readFileSync(state.configPath, 'utf8');

/** Read the config file back. */
const readConfig = () => JSON.parse(fileText()) as Record<string, unknown>;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'config-persist-'));
  state.configPath = path.join(dir, 'jeeves-server.config.json');
  state.failWrite = false;
  state.reloads = 0;
  vi.stubEnv('KEY_PRIMARY', 'primary-seed');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('writeInsiderSeedToConfig', () => {
  it('sets seed and keyCreatedAt on the insider matched case-insensitively, keeps everything else (${VAR}s too) and reloads once', async () => {
    writeConfig(
      config({
        'Ann@Example.com': { scopes: ['/j'], seed: 'old' },
        'bob@example.com': {},
      }),
    );
    await writeInsiderSeedToConfig('ann@EXAMPLE.com', 'new-seed', 't');
    expect(readConfig()).toEqual(
      config({
        'Ann@Example.com': {
          scopes: ['/j'],
          seed: 'new-seed',
          keyCreatedAt: 't',
        },
        'bob@example.com': {},
      }),
    );
    expect(state.reloads).toBe(1);
  });

  it('holds the file lock: a racing update fails fast with 409 instead of overwriting', async () => {
    writeConfig(config({ 'a@x.test': {}, 'b@x.test': {} }));
    const [first, second] = await Promise.allSettled([
      writeInsiderSeedToConfig('a@x.test', 'sa', 'ta'),
      writeInsiderSeedToConfig('b@x.test', 'sb', 'tb'),
    ]);
    expect(first.status).toBe('fulfilled');
    expect(second).toMatchObject({
      status: 'rejected',
      reason: { code: 'SERVER_CONFLICT', statusCode: 409 },
    });
    expect(readConfig().insiders).toEqual({
      'a@x.test': { seed: 'sa', keyCreatedAt: 'ta' },
      'b@x.test': {},
    });
    // The lock is released afterwards: the next update succeeds.
    await writeInsiderSeedToConfig('b@x.test', 'sb', 'tb');
    expect(readConfig().insiders).toMatchObject({
      'b@x.test': { seed: 'sb', keyCreatedAt: 'tb' },
    });
  });
});

describe('updateInsiderEntry', () => {
  it('sets the MCP and session fields beside the others', async () => {
    writeConfig(config({ 'a@x.test': { seed: 's' } }));
    const time = '2026-11-30T10:00:00.000Z';
    await updateInsiderEntry('a@x.test', {
      mcpSeed: 'm',
      mcpKeyCreatedAt: time,
      sessionsValidFrom: time,
    });
    expect(readConfig().insiders).toEqual({
      'a@x.test': {
        seed: 's',
        mcpSeed: 'm',
        mcpKeyCreatedAt: time,
        sessionsValidFrom: time,
      },
    });
  });
});

describe('a refused config write', () => {
  /** A case: its name, the file it starts from and the write to try. */
  type Case = [string, () => void, () => Promise<void>, RegExp];

  const cases: Case[] = [
    [
      'an insider the file does not have',
      () => {
        writeConfig(config({ 'bob@example.com': {} }));
      },
      () => writeInsiderSeedToConfig('ann@example.com', 's', 't'),
      /no entry for that insider/,
    ],
    [
      'a file with no insiders at all',
      () => {
        writeConfig({ ...config({}), insiders: undefined });
      },
      () => writeInsiderSeedToConfig('ann@example.com', 's', 't'),
      /no entry for that insider/,
    ],
    [
      'a file that is not JSON',
      () => {
        fs.writeFileSync(state.configPath, '{ "a": not-json-at-all');
      },
      () => updateConfigFile(() => undefined),
      // The line, and none of the text (it may be a secret).
      /^Failed to parse config file .*: [^"]*$/,
    ],
    [
      'a file that is not a JSON object',
      () => {
        fs.writeFileSync(state.configPath, '[]');
      },
      () => updateConfigFile(() => undefined),
      /not a JSON object/,
    ],
    [
      'a change that would make the config invalid',
      () => {
        writeConfig(config({}));
      },
      () =>
        updateConfigFile((raw) => {
          raw.auth = { modes: [], sessionsValidFrom: 'later' };
        }),
      /result is invalid: auth\.modes: .*; auth\.sessionsValidFrom/,
    ],
    [
      'a failed write',
      () => {
        writeConfig(config({ 'a@x.test': {} }));
        state.failWrite = true;
      },
      () => writeInsiderSeedToConfig('a@x.test', 's', 't'),
      /disk full/,
    ],
    [
      'a change that throws',
      () => {
        writeConfig(config({}));
      },
      () =>
        updateConfigFile(() => {
          throw new Error('change failed');
        }),
      /change failed/,
    ],
  ];

  it.each(cases)(
    'throws for %s, leaves the file as it was and reloads nothing',
    async (_name, setup, run, message) => {
      setup();
      const before = fileText();
      await expect(run()).rejects.toThrow(message);
      expect(fileText()).toBe(before);
      expect(state.reloads).toBe(0);
    },
  );
});
