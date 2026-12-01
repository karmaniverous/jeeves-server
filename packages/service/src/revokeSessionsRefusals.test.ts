/**
 * What `revokeSessions` refuses, through the real app (Decision 36; next-sessions.md; next-api.md): `all` without the instance's host name or from a scoped insider, any identity but a browser session, a session already revoked; and a failed config write answers 500 (409 under a held lock) with nothing revoked or logged.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import { getConfig } from './config/index.js';
import { WIRE_SEEDS } from './test/wire/wireFixture.js';
import {
  bearer,
  configFile,
  oldSession,
  useRevokeWire,
} from './testing/revokeWire.js';
import { withConfigLock } from './util/configPersist.js';

const { wire, revoke, drivesStatus, events } = useRevokeWire();

/** The config file's text. */
const configText = () => fs.readFileSync(getConfig().configPath, 'utf8');

describe('revokeSessions: all insiders', () => {
  it.each([
    ['missing', undefined],
    ['wrong', 'other.test'],
    ['a port', 'wire.test:443'],
  ])('needs confirmHost (%s: 400, nothing written)', async (_name, host) => {
    const before = configText();
    const res = await revoke(oldSession('admin'), {
      target: 'all',
      ...(host === undefined ? {} : { confirmHost: host }),
    });
    expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([
      400,
      'SERVER_INVALID_REQUEST',
    ]);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(configText()).toBe(before);
  });

  it('refuses a scoped insider (403, nothing written)', async () => {
    const before = configText();
    const res = await revoke(oldSession('scoped'), {
      target: 'all',
      confirmHost: 'wire.test',
    });
    expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([
      403,
      'SERVER_FORBIDDEN',
    ]);
    expect(configText()).toBe(before);
  });
});

describe('revokeSessions: browser sessions only', () => {
  it.each([
    ['an MCP key', bearer('admin'), undefined, 403],
    ['a machine insider key', {}, computeInsiderKey(WIRE_SEEDS.primary), 403],
    // Not an identity on this entry (no `loginSeedKey`): no credential.
    ['a login-seed key', {}, computeInsiderKey(WIRE_SEEDS.admin), 401],
    ['no credential', {}, undefined, 401],
  ])('refuses %s', async (_name, headers, k, status) => {
    const res = await wire().app.inject({
      method: 'POST',
      url: `/api/revoke-sessions${k ? `?k=${k}` : ''}`,
      headers,
      payload: { target: 'self' },
    });
    expect(res.statusCode).toBe(status);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('refuses a session issued before the cut-off', async () => {
    const res = await revoke(oldSession('admin'), { target: 'self' });
    expect(res.statusCode).toBe(200);
    expect(
      (await revoke(oldSession('admin'), { target: 'self' })).statusCode,
    ).toBe(401);
  });
});

describe('revokeSessions: a failed write', () => {
  it('answers 409 while another write holds the lock, and logs nothing', async () => {
    const res = await withConfigLock(() =>
      revoke(oldSession('admin'), { target: 'self' }),
    );
    expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([
      409,
      'SERVER_CONFLICT',
    ]);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await drivesStatus(oldSession('admin'))).toBe(200);
    expect(await events(oldSession('admin'))).toEqual([]);
  });

  it('answers 500 when the file cannot be written as valid config, and logs nothing', async () => {
    const config = configFile();
    // The running config stays loaded; the file on disk no longer loads.
    (config as Record<string, unknown>).port = 'not a port';
    fs.writeFileSync(getConfig().configPath, JSON.stringify(config));
    const res = await revoke(oldSession('admin'), {
      target: 'all',
      confirmHost: 'wire.test',
    });
    expect(res.statusCode).toBe(500);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await events(oldSession('admin'))).toEqual([]);
  });
});
