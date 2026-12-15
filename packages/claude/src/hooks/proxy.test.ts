import { describe, expect, it, vi } from 'vitest';

import { useEnvProxy } from './proxy.js';

describe('useEnvProxy', () => {
  it("turns on Node's proxy support where Node has it", () => {
    const setGlobalProxyFromEnv = vi.fn();
    expect(useEnvProxy({ setGlobalProxyFromEnv })).toBe(true);
    expect(setGlobalProxyFromEnv).toHaveBeenCalledOnce();
  });

  it('fails open when Node refuses the environment', () => {
    const setGlobalProxyFromEnv = () => {
      throw new Error('bad proxy');
    };
    expect(useEnvProxy({ setGlobalProxyFromEnv })).toBe(false);
  });

  it('does nothing on a Node without it', () => {
    expect(useEnvProxy({})).toBe(false);
  });

  it("uses node:http by default, which this Node's tests run on", () => {
    vi.stubEnv('HTTPS_PROXY', '');
    expect(useEnvProxy()).toBe(true);
  });
});
