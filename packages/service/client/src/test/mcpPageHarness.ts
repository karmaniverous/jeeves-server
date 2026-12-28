/**
 * Browser-test harness of the Connect page and its user guide page (Decision 35): mounts a page in the document (inside a router and the undo provider, as the app does), finds what the tests click and read (dialogs render in portals), and the replies and texts the mocked server answers. The caller mocks `@/lib/server` and calls {@link setUpMcpPageTests}. Test-only.
 */
import type { SharingSettings } from '@karmaniverous/jeeves-server-core';
import { ServerError } from '@karmaniverous/jeeves-server-sdk';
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
export const NEW_KEY = 'f9e8'.padEnd(64, 'd');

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

/**
 * A server error as the SDK throws it.
 *
 * @param status - HTTP status.
 * @param code - The server's code.
 * @param message - Its message.
 * @returns The error.
 */
export const serverError = (status: number, code: string, message: string) =>
  new ServerError({ status, code, message });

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

/** The two plugins an instance serves everyone. */
export const SERVED_PLUGINS = {
  publicHost: 'jeeves.test',
  marketplaceUrl: 'https://jeeves.test/claude/marketplace.json',
  plugin: { name: 'jeeves-jeeves-test', version: '0.1.0+abcd1234' },
  skills: { name: 'jeeves-skills', version: '0.1.0+ef567890' },
  pluginUrl: 'https://jeeves.test/claude/jeeves-jeeves-test-0.1.0+abcd1234.zip',
  skillsUrl: 'https://jeeves.test/claude/jeeves-skills-0.1.0+ef567890.zip',
};

/** `jeeves-admin`, offered to a reader with access to it. */
export const SERVED_ADMIN = {
  name: 'jeeves-admin',
  version: '0.13.0+abcd1234',
  tools: { version: '0.13.0', policyVersion: 1 },
  pluginUrl:
    'https://jeeves.test/jeeves-tools/jeeves-admin-0.13.0%2Babcd1234.zip',
  toolsUrl: 'https://jeeves.test/jeeves-tools/jeeves-tools-0.13.0.tgz',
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

/** The key as the card shows it. */
export const keyText = () => byTestId('mcp-key')?.textContent ?? '';

/** The button or tab whose text or label is `label`, if shown. */
export const control = (label: string) =>
  [...document.body.querySelectorAll<HTMLElement>('button, [role="tab"]')].find(
    (el) =>
      el.textContent.trim() === label ||
      el.getAttribute('aria-label') === label,
  );

/** The confirmation dialog, if shown. */
export const dialog = () => document.body.querySelector('[role="alertdialog"]');

/** The alert inside the dialog, if any. */
export const dialogAlert = () =>
  dialog()?.querySelector('[role="alert"]')?.textContent ?? null;

/** The page-level alert, if any. */
export const pageAlert = () =>
  document.body.querySelector('[role="alert"]')?.textContent ?? null;

/** Wait for the key card. */
export async function keyShown(): Promise<void> {
  await waitFor(() => {
    expect(byTestId('mcp-key')).not.toBeNull();
  });
}

/** Click a button or tab once it is shown. */
export async function click(label: string): Promise<void> {
  await waitFor(() => {
    expect(control(label)).toBeDefined();
  });
  await userEvent.click(control(label)!);
}

/** Mount the page with a key and open the tab of the other AI clients. */
export async function mountMcpTab(): Promise<void> {
  await mountPage();
  await keyShown();
  await click('Other AI clients (MCP)');
}

/** The connection snippet as the code viewer shows it (line numbers included). */
export const snippetText = () => byTestId('mcp-snippet')?.textContent ?? '';

/** The code viewer's toolbars in the connection snippet: one, unless an old one was left behind. */
export const snippetToolbars = () => [
  ...(byTestId('mcp-snippet')?.querySelectorAll<HTMLElement>('.cm6-toolbar') ??
    []),
];

/** The copy button of the connection snippet (the first, were there several). */
export const snippetCopyButton = () =>
  snippetToolbars()[0]?.querySelector<HTMLElement>('button:last-child');

/** Press the code viewer's copy button of the connection snippet, once it shows `text`. */
export async function copySnippet(text: string): Promise<void> {
  await waitFor(() => {
    expect(snippetText()).toContain(text);
    expect(snippetCopyButton()?.title).toBe('Copy to clipboard');
  });
  await userEvent.click(snippetCopyButton()!);
}

/** Press the dialog's own Rotate MCP key (the confirmation). */
export async function confirmRotate(): Promise<void> {
  const confirm = [
    ...(dialog()?.querySelectorAll<HTMLElement>('button') ?? []),
  ].find((b) => b.textContent.trim() === 'Rotate MCP key');
  await userEvent.click(confirm!);
}
