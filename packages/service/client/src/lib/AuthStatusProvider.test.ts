/**
 * The auth status provider says when the status has loaded (or failed to),
 * so pages never judge access on the defaults (#325).
 */
import { describe, expect, it, vi } from 'vitest';

import {
  AuthStatusContext,
  type AuthStatusState,
} from '@/lib/AuthStatusContext';
import { createElement, mountComponent, settle } from '@/test/reactHarness';

const client = vi.hoisted(() => ({ authStatus: vi.fn() }));
vi.mock('./server', () => ({ client, server: { rotateKey: vi.fn() } }));

const { AuthStatusProvider } = await import('./AuthStatusProvider');

/** Mount the provider; the latest context value it gives. */
async function mountProvider() {
  const seen: { current?: AuthStatusState } = {};
  const Probe = () =>
    createElement(AuthStatusContext.Consumer, null, (value) => {
      seen.current = value;
      return null;
    });
  const page = await mountComponent(
    () => createElement(AuthStatusProvider, null, createElement(Probe)),
    {},
  );
  return { seen, page };
}

describe('AuthStatusProvider', () => {
  it('is not loaded until the status arrives, then loaded with it', async () => {
    let answer: (value: unknown) => void = () => undefined;
    client.authStatus.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { seen, page } = await mountProvider();
    expect(seen.current).toMatchObject({ loaded: false, isAdmin: false });
    await settle(() => {
      answer({ authenticated: true, isInsider: true, isAdmin: true });
    });
    expect(seen.current).toMatchObject({
      loaded: true,
      isInsider: true,
      isAdmin: true,
    });
    await page.unmount();
  });

  it('is loaded, with nothing granted, when the status call fails', async () => {
    client.authStatus.mockRejectedValueOnce(new Error('down'));
    const { seen, page } = await mountProvider();
    await settle();
    expect(seen.current).toMatchObject({
      loaded: true,
      isInsider: false,
      isAdmin: false,
    });
    await page.unmount();
  });
});
