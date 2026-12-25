import type { PluginApi } from '@karmaniverous/jeeves';
import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import { getPluginInsiderKey, getPluginKey } from './helpers.js';

describe('getPluginInsiderKey', () => {
  it('derives the insider key of the configured seed', () => {
    const api = {
      config: {
        plugins: {
          entries: {
            'jeeves-server-openclaw': { config: { pluginKey: 'my-seed' } },
          },
        },
      },
    } as unknown as PluginApi;
    expect(getPluginInsiderKey(api)).toBe(computeInsiderKey('my-seed'));
  });

  it('is undefined without a seed', () => {
    expect(getPluginInsiderKey({} as PluginApi)).toBeUndefined();
  });
});

describe('getPluginKey', () => {
  it('returns undefined when no config', () => {
    expect(getPluginKey({} as PluginApi)).toBeUndefined();
  });

  it('returns configured key', () => {
    const api = {
      config: {
        plugins: {
          entries: {
            'jeeves-server-openclaw': {
              config: { pluginKey: 'my-seed' },
            },
          },
        },
      },
    } as unknown as PluginApi;
    expect(getPluginKey(api)).toBe('my-seed');
  });
});
