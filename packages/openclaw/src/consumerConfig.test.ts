/**
 * The plugin's key as consumer config (Decision 83, #339): `package.json` declares `jeeves.consumerConfig` (parent `server`, a slice `{ key }`, `key` synced with the plugin's `pluginKey`, which the manifest declares), and the plugin registers without `pluginKey` (the state `jeeves install` leaves until the secret lands), calls going without a key until it is set, then with its insider key.
 */

import { readFileSync } from 'node:fs';

import type { PluginApi, ToolDescriptor } from '@karmaniverous/jeeves';
import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PLUGIN_ID } from './constants.js';
import register from './index.js';

const readJson = (relative: string): unknown =>
  JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf-8'));

const pkg = readJson('../package.json') as {
  jeeves?: { consumerConfig?: Record<string, unknown> };
};
const manifest = readJson('../openclaw.plugin.json') as {
  id: string;
  configSchema: { properties: Partial<Record<string, { type?: string }>> };
};

describe('jeeves.consumerConfig', () => {
  it('declares the key slice of the server config, synced with pluginKey', () => {
    expect(pkg.jeeves?.consumerConfig).toEqual({
      parent: 'server',
      schema: {
        type: 'object',
        properties: {
          key: {
            type: 'string',
            minLength: 1,
            description: expect.any(String) as unknown,
          },
        },
      },
      secrets: { key: 'pluginKey' },
    });
  });

  it('writes the secret to a plugin-config field the manifest declares', () => {
    // jeeves install checks this after the install, before writing it.
    expect(manifest.id).toBe(PLUGIN_ID);
    expect(manifest.configSchema.properties['pluginKey']?.type).toBe('string');
  });
});

describe('registering without pluginKey', () => {
  const SEED = 'consumer-seed';
  const fetchMock = vi.fn(() =>
    Promise.resolve(
      new Response('[]', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );

  beforeEach(() => {
    vi.stubEnv('JEEVES_CONFIG_ROOT', '');
    vi.stubEnv('JEEVES_SERVER_PLUGIN_KEY', '');
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  /** The URL and headers of the latest fetch, as one string. */
  const lastRequest = () => {
    const [input, init] = fetchMock.mock.lastCall as unknown as [
      string | URL | Request,
      RequestInit | undefined,
    ];
    const url = input instanceof Request ? input.url : String(input);
    const headers = new Headers(
      input instanceof Request ? input.headers : init?.headers,
    );
    return `${url} ${JSON.stringify([...headers.entries()])}`;
  };

  it('registers, calls without a key, then with its key once pluginKey lands', async () => {
    const pluginConfig: Record<string, unknown> = {};
    const tools = new Map<string, ToolDescriptor>();
    const api = {
      registerTool: (tool: ToolDescriptor) => {
        tools.set(tool.name, tool);
      },
      logger: { warn: vi.fn() },
      config: {
        plugins: { entries: { [PLUGIN_ID]: { config: pluginConfig } } },
      },
    } as unknown as PluginApi;

    expect(() => {
      register(api);
    }).not.toThrow();
    const drives = tools.get('server_drives');
    if (!drives) throw new Error('server_drives not registered');

    await drives.execute('call-1', {});
    expect(lastRequest()).not.toContain(computeInsiderKey(SEED));
    expect(lastRequest()).not.toMatch(/[?&]k=/);

    pluginConfig['pluginKey'] = SEED;
    await drives.execute('call-2', {});
    expect(lastRequest()).toContain(computeInsiderKey(SEED));
  });
});
