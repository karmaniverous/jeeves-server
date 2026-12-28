/**
 * The Connect page's layout in real Chromium: a tab for Claude and one for other clients, and beside them what applies to every client; the downloads, the saving choice and the connected apps in sight without scrolling; nothing wider than a phone's screen; what stays when a load fails; and a refusal for want of a session said once, alone. The server is a set of mocks.
 */
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import {
  byTestId,
  click,
  KEY,
  keyShown,
  mountMcpTab,
  mountPage,
  NO_PLUGIN_DASHBOARD,
  pageAlert,
  reply,
  SERVED_ADMIN,
  SERVED_PLUGINS,
  serverError,
  setUpMcpPageTests,
} from '@/test/mcpPageHarness';
import { waitFor } from '@/test/waitFor';

const server = vi.hoisted(() => ({
  mcpKey: vi.fn(),
  mcpKeyCreate: vi.fn(),
  mcpKeyRotate: vi.fn(),
  grants: vi.fn(() => Promise.resolve([])),
  grantRevoke: vi.fn(),
  authStatus: vi.fn(),
  claudeDashboard: vi.fn(),
  status: vi.fn(),
}));
vi.mock('@/lib/server', () => ({ server, client: server }));

setUpMcpPageTests(server);

const DASHBOARD = {
  ...NO_PLUGIN_DASHBOARD,
  served: SERVED_PLUGINS,
  admin: { served: SERVED_ADMIN },
};

/** The page's scrolling area. */
const main = () => document.body.querySelector('main')!;

/** Whether the card with this heading is on the screen, seen by the reader. */
const heading = (text: string) =>
  [...document.body.querySelectorAll('h2, h3')].find(
    (h) => h.textContent === text,
  );
const seen = (text: string) => heading(text)?.checkVisibility() ?? false;

/** Mount the page with everything on offer, at this size. */
async function mountAt(width: number, height: number): Promise<void> {
  await page.viewport(width, height);
  server.mcpKey.mockResolvedValue(reply(KEY));
  server.claudeDashboard.mockResolvedValue(DASHBOARD);
  await mountPage();
  await keyShown();
  await waitFor(() => {
    expect(byTestId('claude-downloads')).not.toBeNull();
    expect(byTestId('no-connected-apps')).not.toBeNull();
  });
}

describe('grouped by what is connected', () => {
  const CLAUDE = ['Plugins', 'Saving your conversations', 'Set up Claude'];
  const MCP = ['Your address and key', 'Set up your client'];
  const EVERY = ['Connected apps', 'This instance', 'Tools'];

  it('has Claude and other clients under a tab each, and the rest beside both', async () => {
    await mountAt(1280, 800);
    const shown = () => [...CLAUDE, ...MCP, ...EVERY].filter(seen);
    expect(shown()).toEqual([...CLAUDE, ...EVERY]);
    await click('Other AI clients (MCP)');
    expect(shown()).toEqual([...MCP, ...EVERY]);
    await click('Claude');
    expect(shown()).toEqual([...CLAUDE, ...EVERY]);
  });

  it('shows the downloads, the saving choice and the connected apps without scrolling', async () => {
    await mountAt(1280, 800);
    const last = [
      ...byTestId('claude-downloads')!.querySelectorAll('a'),
      ...document.body.querySelectorAll('input[name="transcript-sharing"]'),
      byTestId('no-connected-apps')!,
    ].map((element) => element.getBoundingClientRect().bottom);
    expect(Math.max(...last)).toBeLessThan(window.innerHeight);
  });

  it.each([
    ['Claude', () => mountAt(390, 800)],
    [
      'the other clients',
      async () => {
        await mountAt(390, 800);
        await click('Other AI clients (MCP)');
      },
    ],
  ])('is no wider than a phone: %s', async (_, mount) => {
    await mount();
    expect(main().scrollWidth).toBeLessThanOrEqual(main().clientWidth);
  });

  it('scrolls at the window’s edge', async () => {
    await mountAt(1280, 600);
    expect(main().scrollHeight).toBeGreaterThan(main().clientHeight);
    expect(main().getBoundingClientRect().right).toBe(window.innerWidth);
  });
});

describe('while its parts load, and when a load fails', () => {
  it('says in each card that it is loading', async () => {
    const never = <T>() => new Promise<T>(() => undefined);
    server.mcpKey.mockResolvedValue(reply(KEY));
    server.claudeDashboard.mockImplementation(never);
    server.grants.mockImplementationOnce(never);
    server.status.mockImplementation(never);
    await mountPage();
    await keyShown();
    const loading = [...document.body.querySelectorAll('section')]
      .filter((card) => card.textContent.includes('Loading...'))
      .map((card) => card.querySelector('h2, h3')?.textContent);
    expect(loading).toEqual([
      'Plugins',
      'Saving your conversations',
      'Connected apps',
      'This instance',
    ]);
  });

  it('says a refusal for want of a session once, and shows nothing else', async () => {
    // The key's refusal alone decides it: the dashboard keeps its default reply.
    server.mcpKey.mockRejectedValue(
      serverError(403, 'SERVER_FORBIDDEN', 'Browser session required'),
    );
    await mountPage();
    await waitFor(() => {
      expect(pageAlert()).not.toBeNull();
    });
    expect(
      document.body.textContent.match(/Browser session required/g),
    ).toHaveLength(1);
    expect(document.body.querySelector('[role="tab"]')).toBeNull();
    expect(heading('Connected apps')).toBeUndefined();
    expect(server.grants).not.toHaveBeenCalled();
  });

  it('keeps everything but the key when that cannot load', async () => {
    server.mcpKey.mockRejectedValue(new Error('key store offline'));
    server.claudeDashboard.mockResolvedValue(DASHBOARD);
    await mountPage();
    await waitFor(() => {
      expect(byTestId('claude-downloads')).not.toBeNull();
      expect(byTestId('no-connected-apps')).not.toBeNull();
      expect(byTestId('instance-status')).not.toBeNull();
    });
    await click('Other AI clients (MCP)');
    expect(pageAlert()).toBe('key store offline');
    expect(byTestId('mcp-key')).toBeNull();
  });

  it('keeps the other clients when Claude’s part cannot load', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    server.claudeDashboard.mockRejectedValue(new Error('dashboard offline'));
    await mountMcpTab();
    expect(byTestId('claude-load-error')?.textContent).toBe(
      'dashboard offline',
    );
    expect(byTestId('saving-load-error')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Loading...');
    expect(byTestId('mcp-key')?.checkVisibility()).toBe(true);
  });
});
