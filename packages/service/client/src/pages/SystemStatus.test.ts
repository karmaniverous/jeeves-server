/**
 * The System status page says it is for admins only once the caller's
 * auth status is known, never while it is loading.
 */
import { describe, expect, it, vi } from 'vitest';

import { AuthStatusContext } from '@/lib/AuthStatusContext';
import {
  createElement,
  MemoryRouter,
  mountComponent,
} from '@/test/reactHarness';

vi.mock('@/lib/server', () => ({
  server: { systemStatus: vi.fn(() => new Promise(() => undefined)) },
}));

const { SystemStatus } = await import('./SystemStatus');

const NOT_FOR_YOU = 'System status is for insiders with no scopes configured.';

/** The page under an auth status. */
function Page({ loaded, isAdmin }: { loaded: boolean; isAdmin: boolean }) {
  return createElement(
    MemoryRouter,
    null,
    createElement(
      AuthStatusContext.Provider,
      {
        value: {
          isInsider: true,
          isAdmin,
          loaded,
          searchEnabled: false,
          rotateKey: () => Promise.resolve(),
        },
      },
      createElement(SystemStatus),
    ),
  );
}

describe('SystemStatus page', () => {
  it('says nothing about access while the auth status loads', async () => {
    const page = await mountComponent(Page, { loaded: false, isAdmin: false });
    expect(page.container.textContent).not.toContain(NOT_FOR_YOU);
    await page.rerender({ loaded: true, isAdmin: false });
    expect(page.container.textContent).toContain(NOT_FOR_YOU);
    await page.unmount();
  });

  it('shows the checks to an admin', async () => {
    const page = await mountComponent(Page, { loaded: true, isAdmin: true });
    expect(page.container.textContent).not.toContain(NOT_FOR_YOU);
    expect(page.container.querySelector('h1')?.textContent).toBe(
      'System status',
    );
    await page.unmount();
  });
});
