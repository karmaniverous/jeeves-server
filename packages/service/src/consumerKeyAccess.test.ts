import fs from 'node:fs';

import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { getConfig, initConfig } from './config/index.js';
import { startWireApp, type WireApp } from './test/wire/wireApp.js';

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
    c.keys = { ...(c.keys as object), ...keys };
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

describe('the plugin key as a consumer slice', () => {
  it(
    'keeps a 3.16.1 config with keys._plugin and no slice working',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'A plugin set up on an older version is refused after an update.',
      },
    },
    async () => {
      reconfigure(withKeys({ _plugin: PLUGIN_SEED }));
      expect(getConfig()).not.toHaveProperty('consumers');
      expect(await statusWith(PLUGIN_SEED)).toMatchObject({
        email: 'key:_plugin',
        isAdmin: true,
      });
    },
  );
});
