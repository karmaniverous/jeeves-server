/**
 * The System status page: for admins it shows each component's state,
 * version, problems and failing time, the overall state and when it was
 * checked, and checks again on request; it says it is for admins only once
 * the caller's auth status is known, never while it is loading.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthStatusContext } from '@/lib/AuthStatusContext';
import {
  createElement,
  MemoryRouter,
  mountComponent,
  settle,
} from '@/test/reactHarness';

const server = vi.hoisted(() => ({ systemStatus: vi.fn() }));
vi.mock('@/lib/server', () => ({ server }));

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

const REPLY = {
  checkedAt: '2026-11-30T12:00:00.000Z',
  components: [
    { name: 'server', state: 'up', version: '3.17.0', problems: [] },
    {
      name: 'watcher',
      state: 'degraded',
      version: '0.20.0',
      problems: ['Indexing is failing', 'Indexing is failing'],
      failingSince: '2026-11-29T00:00:00.000Z',
    },
    { name: 'qdrant', state: 'up', problems: [] },
  ],
};

beforeEach(() => {
  server.systemStatus.mockReset();
});

describe('SystemStatus page', () => {
  it('says nothing about access while the auth status loads', async () => {
    server.systemStatus.mockReturnValue(new Promise(() => undefined));
    const page = await mountComponent(Page, { loaded: false, isAdmin: false });
    expect(page.container.textContent).not.toContain(NOT_FOR_YOU);
    await page.rerender({ loaded: true, isAdmin: false });
    expect(page.container.textContent).toContain(NOT_FOR_YOU);
    expect(server.systemStatus).not.toHaveBeenCalled();
    await page.unmount();
  });

  it('shows each component to an admin, and checks again on request', async () => {
    server.systemStatus.mockResolvedValue(REPLY);
    const page = await mountComponent(Page, { loaded: true, isAdmin: true });
    await settle();
    const text = page.container.textContent;
    expect(page.container.querySelector('h1')?.textContent).toBe(
      'System status',
    );
    expect(text).toContain('Checked ');
    expect(text).toContain('jeeves-watcher0.20.0Degraded');
    // The worst state is the overall one; repeated problems are each shown.
    expect(
      page.container.querySelector('h1')?.nextElementSibling?.textContent,
    ).toBe('Degraded');
    expect(text.split('Indexing is failing')).toHaveLength(3);
    expect(text).toContain('Failing since');
    expect(text).toContain('Qdrant');

    const button = page.container.querySelector<HTMLButtonElement>(
      'button[title="Check now"]',
    );
    await settle(() => {
      button?.click();
    });
    expect(server.systemStatus).toHaveBeenCalledTimes(2);
    await page.unmount();
  });

  it('shows why a check failed', async () => {
    server.systemStatus.mockRejectedValue(new Error('boom'));
    const page = await mountComponent(Page, { loaded: true, isAdmin: true });
    await settle();
    expect(page.container.textContent).toContain('boom');
    await page.unmount();
  });
});
