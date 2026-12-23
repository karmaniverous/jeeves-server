// @vitest-environment node
/**
 * The running authorization server (Decision 135): started only when the config enables it with a `grantDir`, loading the grants already there; active only while the running config still enables it over the same folder; and started at server startup with its sweep, reporting files that aren't grants.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { grantConfig } from '../../testing/authorizationServerFixture.js';
import { waitFor } from '../../testing/waitFor.js';
import { loadGrantStore } from './grantStore.js';
import {
  activeAuthorizationServer,
  startAuthorizationServer,
  stopAuthorizationServer,
} from './runtime.js';
import { authorizationServerOf } from './settings.js';
import { startGrants } from './startup.js';

let dir: string;
let grantDir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'as-runtime-'));
  grantDir = path.join(dir, 'grants');
});

afterEach(() => {
  stopAuthorizationServer();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The fixture's block with a change. */
const withBlock = (change: Record<string, unknown>) => {
  const config = grantConfig(grantDir);
  return grantConfig(grantDir, {
    authorizationServer: {
      ...config.authorizationServer,
      ...change,
    } as NonNullable<typeof config.authorizationServer>,
  });
};

describe('authorizationServerOf', () => {
  it('gives the settings when enabled with a grantDir', () => {
    expect(authorizationServerOf(grantConfig(grantDir))).toMatchObject({
      enabled: true,
      grantDir,
      grantIdleDays: 30,
    });
  });

  it.each([
    ['absent', grantConfig(grantDir, { authorizationServer: undefined })],
    ['disabled', withBlock({ enabled: false })],
    ['without a grantDir', withBlock({ grantDir: undefined })],
  ])('gives nothing when %s', (_name, config) => {
    expect(authorizationServerOf(config)).toBeUndefined();
  });
});

describe('startAuthorizationServer', () => {
  it('starts nothing while the config does not enable it', async () => {
    const off = withBlock({ enabled: false });
    expect(await startAuthorizationServer(off)).toBeUndefined();
    expect(activeAuthorizationServer(grantConfig(grantDir))).toBeUndefined();
  });

  it('loads the grants already in grantDir, with empty token tables', async () => {
    const earlier = await loadGrantStore(grantDir);
    await earlier.create({
      id: 'A'.repeat(22),
      insider: 'ann@example.com',
      clientId: 'https://c.example/c.json',
      clientName: 'C',
      resource: 'mcp',
      permission: 'read',
      refresh: { current: 'a'.repeat(64) },
      createdAt: '2026-12-01T00:00:00.000Z',
      lastRefreshedAt: '2026-12-01T00:00:00.000Z',
    });
    const state = await startAuthorizationServer(grantConfig(grantDir));
    expect(state?.store.list()).toHaveLength(1);
    expect(state?.tokens.size).toBe(0);
  });

  it('is active only while the running config enables it over the same folder', async () => {
    await startAuthorizationServer(grantConfig(grantDir));
    expect(activeAuthorizationServer(grantConfig(grantDir))?.settings).toEqual(
      authorizationServerOf(grantConfig(grantDir)),
    );
    expect(
      activeAuthorizationServer(withBlock({ enabled: false })),
    ).toBeUndefined();
    expect(
      activeAuthorizationServer(withBlock({ grantDir: path.join(dir, 'x') })),
    ).toBeUndefined();
    stopAuthorizationServer();
    expect(activeAuthorizationServer(grantConfig(grantDir))).toBeUndefined();
  });
});

describe('startGrants', () => {
  it('starts the server and its sweep, reporting files that are no grant', async () => {
    fs.mkdirSync(grantDir);
    fs.writeFileSync(path.join(grantDir, `${'B'.repeat(22)}.json`), '{}');
    const log = { warn: vi.fn(), error: vi.fn() };
    const stop = await startGrants(() => grantConfig(grantDir), log);
    stop();
    expect(activeAuthorizationServer(grantConfig(grantDir))).toBeDefined();
    expect(log.warn).toHaveBeenCalledWith(
      `Grant file skipped: ${path.join(grantDir, `${'B'.repeat(22)}.json`)} (not a grant)`,
    );
  });

  it('reports a sweep that failed', async () => {
    const earlier = await loadGrantStore(grantDir);
    await earlier.create({
      id: 'A'.repeat(22),
      insider: 'ann@example.com',
      clientId: 'https://c.example/c.json',
      clientName: 'C',
      resource: 'mcp',
      permission: 'read',
      refresh: { current: 'a'.repeat(64) },
      createdAt: new Date(Date.now()).toISOString(),
      lastRefreshedAt: new Date(Date.now()).toISOString(),
    });
    // A config whose insiders can't be read: the sweep's check throws.
    const config = Object.defineProperty(
      grantConfig(grantDir),
      'resolvedInsiders',
      {
        get: () => {
          throw new Error('boom');
        },
      },
    );
    const log = { warn: vi.fn(), error: vi.fn() };
    const stop = await startGrants(() => config, log);
    await waitFor(() => {
      expect(log.error).toHaveBeenCalledWith('Grant sweep failed: Error: boom');
    });
    stop();
  });

  it('starts nothing, and has nothing to stop, while off', async () => {
    const log = { warn: vi.fn(), error: vi.fn() };
    const stop = await startGrants(() => withBlock({ enabled: false }), log);
    stop();
    expect(activeAuthorizationServer(grantConfig(grantDir))).toBeUndefined();
    expect(log.warn).not.toHaveBeenCalled();
  });
});
