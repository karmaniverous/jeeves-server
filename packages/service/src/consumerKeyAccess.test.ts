// @vitest-environment node
/**
 * The OpenClaw plugin's key as a consumer slice (Decisions 83, 85; #339) through the real app (the wire harness's `registerServerApp`): a slice's `key` authenticates as an unscoped machine key named by the consumer id, by insider key (`k`) and by its seed (`X-API-Key`); a 3.16.1 config with `keys._plugin` and no slice works unchanged; both together are two accepted keys; a slice without a key adds none; a consumer id that is also a `keys` name is refused at load.
 */

import fs from 'node:fs';

import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { PLUGIN_CONSUMER_ID } from './cli/program.js';
import { getConfig, initConfig } from './config/index.js';
import { startWireApp, type WireApp } from './test/wire/wireApp.js';

/** The consumer id jeeves' installer writes the plugin's slice under. */
const CONSUMER = PLUGIN_CONSUMER_ID;
const SLICE_SEED = 'c'.repeat(64);
const PLUGIN_SEED = 'p'.repeat(64);

let wire: WireApp;

beforeAll(async () => {
  wire = await startWireApp();
});
afterEach(() => {
  wire.reset();
});
afterAll(async () => {
  await wire.close();
});

/** Reload the wire config with `change` applied to its JSON. */
function reconfigure(change: (config: Record<string, unknown>) => void): void {
  const { configPath } = getConfig();
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<
    string,
    unknown
  >;
  change(config);
  fs.writeFileSync(configPath, JSON.stringify(config));
  initConfig(configPath);
}

/** Add keys to the wire config's `keys`. */
const withKeys =
  (keys: Record<string, string>) => (c: Record<string, unknown>) => {
    c['keys'] = { ...(c['keys'] as object), ...keys };
  };

/** Set the plugin's slice. */
const withSlice = (slice: object) => (c: Record<string, unknown>) => {
  c['consumers'] = { [CONSUMER]: slice };
};

/** `authStatus` with an insider key in `k`. */
async function statusWith(seed: string) {
  const res = await wire.app.inject({
    method: 'GET',
    url: `/api/auth/status?k=${computeInsiderKey(seed)}`,
  });
  return res.json<{
    authenticated: boolean;
    email?: string;
    isAdmin?: boolean;
  }>();
}

/** `insiderKey` with a machine seed in `X-API-Key`: the status. */
async function exchangeWith(seed: string) {
  const res = await wire.app.inject({
    method: 'GET',
    url: '/insider-key',
    headers: { 'x-api-key': seed },
  });
  return res.statusCode;
}

describe('the plugin key as a consumer slice', () => {
  it('authenticates a slice key as an unscoped machine key named by the consumer id', async () => {
    reconfigure(withSlice({ key: SLICE_SEED, $secrets: ['key'] }));
    expect(await statusWith(SLICE_SEED)).toMatchObject({
      authenticated: true,
      email: `key:${CONSUMER}`,
      isAdmin: true,
    });
    expect(await exchangeWith(SLICE_SEED)).toBe(200);
  });

  it('keeps a 3.16.1 config with keys._plugin and no slice working', async () => {
    reconfigure(withKeys({ _plugin: PLUGIN_SEED }));
    expect(getConfig()).not.toHaveProperty('consumers');
    expect(await statusWith(PLUGIN_SEED)).toMatchObject({
      email: 'key:_plugin',
      isAdmin: true,
    });
  });

  it('accepts both, as two keys, when both are set', async () => {
    reconfigure((c) => {
      withKeys({ _plugin: PLUGIN_SEED })(c);
      withSlice({ key: SLICE_SEED, $secrets: ['key'] })(c);
    });
    expect((await statusWith(PLUGIN_SEED)).email).toBe('key:_plugin');
    expect((await statusWith(SLICE_SEED)).email).toBe(`key:${CONSUMER}`);
  });

  it('adds no key for a slice without one', async () => {
    reconfigure(withSlice({ note: 'stored as written' }));
    expect(getConfig().consumers).toEqual({
      [CONSUMER]: { note: 'stored as written' },
    });
    expect(getConfig().resolvedKeys.map((k) => k.name)).not.toContain(CONSUMER);
    expect(await exchangeWith(SLICE_SEED)).toBe(401);
  });

  it('refuses a config whose consumer id is also a keys name', () => {
    expect(() => {
      reconfigure((c) => {
        withKeys({ [CONSUMER]: PLUGIN_SEED })(c);
        withSlice({ key: SLICE_SEED })(c);
      });
    }).toThrow(/a consumer id can't also be a key name/);
  });
});
