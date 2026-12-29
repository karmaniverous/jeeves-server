/**
 * Browser-test harness of the Connect page and its user guide page (Decision 35): mounts a page in the document (inside a router and the undo provider, as the app does), finds what the tests click and read (dialogs render in portals), and the replies and texts the mocked server answers. The caller mocks `@/lib/server` and calls {@link setUpMcpPageTests}. Test-only.
 */
import type { SharingSettings } from '@karmaniverous/jeeves-server-core';
import { afterEach, beforeEach, expect, type Mock, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { UndoProvider } from '@/lib/UndoContext';
import { McpPage } from '@/pages/McpPage';
import {
  createElement,
  MemoryRouter,
  mountComponent,
} from '@/test/reactHarness';
import { waitFor } from '@/test/waitFor';

/** A key, and the key a rotation gives. */
export const KEY = 'a1b2'.padEnd(64, 'c');

/** The `/mcp` URL the server names. */
export const URL = 'https://jeeves.test/mcp';

/**
 * A key reply.
 *
 * @param key - The key, or null before one exists.
 * @param url - The `/mcp` URL, or null without a public origin.
 * @returns The reply.
 */
export const reply = (key: string | null, url: string | null = URL) => ({
  key,
  createdAt: key ? '2026-12-03T10:00:00.000Z' : null,
  url,
});

let unmount: () => Promise<void> = () => Promise.resolve();

/** The settings of a person who set nothing. */
const UNSET_SHARING: SharingSettings = {
  sharing: 'ask',
  projects: [],
  sessions: [],
};

/** The dashboard of an instance that serves no plugin and has no transcripts. */
export const NO_PLUGIN_DASHBOARD = {
  served: null,
  error: null,
  transcripts: { folder: null, lastAt: null, lastFailed: false },
  transcriptSharing: UNSET_SHARING,
};

/** A healthy instance's status. */
export const HEALTHY_STATUS = {
  name: 'jeeves-server',
  version: '3.20.0',
  uptime: 120,
  status: 'healthy',
  health: {},
};

/** The mocked server's dashboard and status calls. */
export interface DashboardMocks {
  claudeDashboard: Mock;
  status: Mock;
}

/**
 * Register the page tests' hooks: the dashboard and status replies set to
 * {@link NO_PLUGIN_DASHBOARD} and {@link HEALTHY_STATUS} before each test (a
 * test may set its own), and the page unmounted and the mocks reset after
 * each.
 *
 * @param server - The mocked server, for a page that loads the dashboard.
 */
export function setUpMcpPageTests(server?: DashboardMocks): void {
  if (server)
    beforeEach(() => {
      server.claudeDashboard.mockResolvedValue(NO_PLUGIN_DASHBOARD);
      server.status.mockResolvedValue(HEALTHY_STATUS);
    });
  afterEach(async () => {
    await unmount();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });
}

/**
 * Mount a page in the document.
 *
 * @param component - The page; the Connect page by default.
 */
export async function mountPage(
  component: typeof McpPage = McpPage,
): Promise<void> {
  const page = await mountComponent(
    () =>
      createElement(
        MemoryRouter,
        null,
        createElement(UndoProvider, null, createElement(component)),
      ),
    {},
  );
  document.body.append(page.container);
  unmount = async () => {
    await page.unmount();
    page.container.remove();
  };
}

/** The element with `data-testid`, if shown. */
export const byTestId = (id: string) =>
  document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`);

/** The button or tab whose text or label is `label`, if shown. */
export const control = (label: string) =>
  [...document.body.querySelectorAll<HTMLElement>('button, [role="tab"]')].find(
    (el) =>
      el.textContent.trim() === label ||
      el.getAttribute('aria-label') === label,
  );

/** The page-level alert, if any. */
export const pageAlert = () =>
  document.body.querySelector('[role="alert"]')?.textContent ?? null;

/** Click a button or tab once it is shown. */
export async function click(label: string): Promise<void> {
  await waitFor(() => {
    expect(control(label)).toBeDefined();
  });
  await userEvent.click(control(label)!);
}
