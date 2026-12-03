/**
 * Browser-test harness of the MCP page (Decision 35): mounts the page in the document, finds what the tests click and read (dialogs render in portals), and the replies and texts the mocked server answers. The caller mocks `@/lib/server` with {@link McpServerMock} and calls {@link setUpMcpPageTests}. Test-only.
 */
import { ServerError } from '@karmaniverous/jeeves-server-sdk';
import { afterEach, beforeEach, expect, type Mock, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { McpPage } from '@/pages/McpPage';
import {
  createElement,
  MemoryRouter,
  mountComponent,
} from '@/test/reactHarness';

/** The mocked server calls the page makes. */
export interface McpServerMock {
  mcpKey: Mock;
  mcpKeyCreate: Mock;
  mcpKeyRotate: Mock;
  publicContent: Mock;
  authStatus: Mock;
}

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

/** The rendered guide, with the placeholders the page fills. */
const GUIDE =
  '<h1>Using Jeeves</h1><p>Endpoint <code>YOUR_MCP_URL</code></p><pre><code>curl -H "Authorization: Bearer YOUR_MCP_KEY" YOUR_SERVER_URL/api/upload/x</code></pre>';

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

/**
 * Register the page tests' hooks: the guide answered, and the page
 * unmounted and the mocks reset after each test.
 *
 * @param server - The mocked server.
 */
export function setUpMcpPageTests(server: McpServerMock): void {
  beforeEach(() => {
    server.publicContent.mockResolvedValue({ type: 'markdown', html: GUIDE });
  });
  afterEach(async () => {
    await unmount();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });
}

/** Mount the page in the document. */
export async function mountPage(): Promise<void> {
  const page = await mountComponent(
    () => createElement(MemoryRouter, null, createElement(McpPage)),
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
  await vi.waitFor(() => {
    expect(byTestId('mcp-key')).not.toBeNull();
  });
}

/** Click a button or tab once it is shown. */
export async function click(label: string): Promise<void> {
  await vi.waitFor(() => {
    expect(control(label)).toBeDefined();
  });
  await userEvent.click(control(label) as HTMLElement);
}

/** Press the dialog's own Rotate MCP key (the confirmation). */
export async function confirmRotate(): Promise<void> {
  const confirm = [
    ...(dialog()?.querySelectorAll<HTMLElement>('button') ?? []),
  ].find((b) => b.textContent.trim() === 'Rotate MCP key');
  await userEvent.click(confirm as HTMLElement);
}
