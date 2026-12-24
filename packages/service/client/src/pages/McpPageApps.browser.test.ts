/**
 * The Connect page's key-less connections and Connected apps card in real Chromium (spec 3.19 §8.2; Decisions 128, 144, 150, 163, 166): the support text names ChatGPT as supported, the OAuth section gives the `/mcp` URL and no Claude connector (Claude's apps get theirs from the plugin, spec 3.20 Design 6); each connected app is listed with its `client_id`'s host (or "configured on this server"), its level in plain words and its dates; Disconnect revokes only once confirmed, a failure keeps the dialog open with the reason, and an app already gone (404) leaves the list as the server now has it. The server is a set of mocks.
 */
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import {
  byTestId,
  click,
  control,
  dialog,
  dialogAlert,
  KEY,
  keyShown,
  mountPage,
  reply,
  serverError,
  setUpMcpPageTests,
  URL,
} from '@/test/mcpPageHarness';
import { waitFor } from '@/test/waitFor';

const server = vi.hoisted(() => ({
  mcpKey: vi.fn(),
  mcpKeyCreate: vi.fn(),
  mcpKeyRotate: vi.fn(),
  grants: vi.fn(),
  grantRevoke: vi.fn(),
  authStatus: vi.fn(),
  claudeDashboard: vi.fn(),
  status: vi.fn(),
}));
vi.mock('@/lib/server', () => ({ server, client: server }));

setUpMcpPageTests(server);

/** A grant as `grants` lists it. */
const grant = (
  id: string,
  clientId: string,
  clientName: string,
  permission = 'write',
) => ({
  id,
  clientId,
  clientName,
  resource: 'mcp',
  permission,
  createdAt: '2026-12-08T12:00:00.000Z',
  lastRefreshedAt: '2026-12-08T13:00:00.000Z',
  expiresAt: '2027-01-07T13:00:00.000Z',
});

const CLAUDE = grant(
  'g1',
  'https://claude.ai/oauth/mcp-oauth-client-metadata',
  'Claude',
);
const STATIC = grant('g2', 'my-agent', 'My agent', 'read');

const apps = () => [
  ...document.body.querySelectorAll<HTMLElement>(
    '[data-testid="connected-app"]',
  ),
];

/** Mount the page with these grants and wait for the list. */
async function mountWith(grants: unknown[]): Promise<void> {
  server.mcpKey.mockResolvedValue(reply(KEY));
  server.grants.mockResolvedValue(grants);
  await mountPage();
  await keyShown();
  await waitFor(() => {
    expect(server.grants).toHaveBeenCalled();
  });
}

/** Press the dialog's own Disconnect. */
async function confirmDisconnect(): Promise<void> {
  const confirm = [
    ...(dialog()?.querySelectorAll<HTMLElement>('button') ?? []),
  ].find((b) => b.textContent.trim() === 'Disconnect');
  confirm!.click();
  await Promise.resolve();
}

describe('connecting without a key', () => {
  it('says ChatGPT is supported and how to connect it, and leaves Claude to the plugin', async () => {
    await mountWith([]);
    const text = document.body.textContent;
    expect(text).toContain('ChatGPT connectors are supported');
    expect(text).not.toContain('not supported');
    expect(byTestId('mcp-oauth-url')?.textContent).toBe(URL);
    expect(byTestId('mcp-oauth-chatgpt')?.textContent).toContain('OAuth');
    expect(byTestId('mcp-oauth-claude-ai')).toBeNull();
    expect(byTestId('mcp-oauth-claude-code')).toBeNull();
    expect(text).not.toContain('custom connector');
  });
});

describe('Connected apps', () => {
  it('says when nothing is connected', async () => {
    await mountWith([]);
    await waitFor(() => {
      expect(byTestId('no-connected-apps')).not.toBeNull();
    });
  });

  it('lists each app with its host, level in words and dates', async () => {
    await mountWith([CLAUDE, STATIC]);
    await waitFor(() => {
      expect(apps()).toHaveLength(2);
    });
    const [claude, mine] = apps().map((a) => a.textContent);
    expect(claude).toContain(
      'Claude (from claude.ai): write, may see files; create and change files, including overwriting them.',
    );
    expect(claude).toContain(
      `Connected ${new Date(CLAUDE.createdAt).toLocaleString()}`,
    );
    expect(claude).toContain(
      `expires ${new Date(CLAUDE.expiresAt).toLocaleString()}`,
    );
    expect(mine).toContain(
      'My agent (configured on this server): read, may see files.',
    );
  });

  it('disconnects an app only once confirmed', async () => {
    server.grantRevoke.mockResolvedValue({ id: 'g1' });
    await mountWith([CLAUDE, STATIC]);
    await click('Disconnect Claude');
    expect(dialog()?.textContent).toContain('Disconnect Claude?');
    expect(dialog()?.textContent).toContain('loses access at once');
    await click('Cancel');
    expect(server.grantRevoke).not.toHaveBeenCalled();
    expect(apps()).toHaveLength(2);
    await click('Disconnect Claude');
    await confirmDisconnect();
    await waitFor(() => {
      expect(apps()).toHaveLength(1);
    });
    expect(server.grantRevoke).toHaveBeenCalledExactlyOnceWith({ id: 'g1' });
    expect(apps()[0].textContent).toContain('My agent');
    expect(dialog()).toBeNull();
  });

  it('keeps the dialog open with the reason when the revocation fails', async () => {
    server.grantRevoke.mockRejectedValue(
      serverError(500, 'SERVER_INTERNAL', 'The grant store is busy'),
    );
    await mountWith([CLAUDE]);
    await click('Disconnect Claude');
    await confirmDisconnect();
    await waitFor(() => {
      expect(dialogAlert()).toBe('The grant store is busy');
    });
    expect(apps()).toHaveLength(1);
    await click('Cancel');
    await click('Disconnect Claude');
    expect(dialogAlert()).toBeNull();
  });

  it('shows the list as the server has it when the app was already gone (404)', async () => {
    server.grantRevoke.mockRejectedValue(
      serverError(404, 'SERVER_NOT_FOUND', 'Not found'),
    );
    await mountWith([CLAUDE, STATIC]);
    server.grants.mockResolvedValue([STATIC]);
    await click('Disconnect Claude');
    await confirmDisconnect();
    await waitFor(() => {
      expect(apps()).toHaveLength(1);
    });
    expect(server.grants).toHaveBeenCalledTimes(2);
    expect(dialog()).toBeNull();
  });

  it('says plainly when the list cannot be loaded', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    server.grants.mockRejectedValue(
      serverError(500, 'SERVER_INTERNAL', 'Boom'),
    );
    await mountPage();
    await keyShown();
    await waitFor(() => {
      expect(document.body.textContent).toContain('Boom');
    });
  });

  it('cannot be closed mid-disconnect, and shows the outcome', async () => {
    let fail: (e: unknown) => void = () => undefined;
    server.grantRevoke.mockReturnValue(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    await mountWith([CLAUDE]);
    await click('Disconnect Claude');
    await confirmDisconnect();
    await waitFor(() => {
      expect(control('Cancel')?.hasAttribute('disabled')).toBe(true);
    });
    await userEvent.keyboard('{Escape}');
    expect(dialog()?.getAttribute('data-state')).toBe('open');
    fail(serverError(500, 'SERVER_INTERNAL', 'The grant store is busy'));
    await waitFor(() => {
      expect(dialogAlert()).toBe('The grant store is busy');
    });
  });

  it('closes the dialog and says so when the list cannot be read again after a 404', async () => {
    server.grantRevoke.mockRejectedValue(
      serverError(404, 'SERVER_NOT_FOUND', 'Not found'),
    );
    await mountWith([CLAUDE]);
    server.grants.mockRejectedValue(
      serverError(500, 'SERVER_INTERNAL', 'List unavailable'),
    );
    await click('Disconnect Claude');
    await confirmDisconnect();
    await waitFor(() => {
      expect(document.body.textContent).toContain('List unavailable');
    });
    expect(dialog()).toBeNull();
    // The list is left as it was last read.
    expect(apps()).toHaveLength(1);
  });

  it('shows a network failure in the dialog, the app kept', async () => {
    server.grantRevoke.mockRejectedValue(new TypeError('Failed to fetch'));
    await mountWith([CLAUDE]);
    await click('Disconnect Claude');
    await confirmDisconnect();
    await waitFor(() => {
      expect(dialogAlert()).toBe('Failed to fetch');
    });
    expect(apps()).toHaveLength(1);
  });
});

describe('copy buttons', () => {
  it('give the two copies of the MCP URL different names', async () => {
    await mountWith([]);
    const labels = [
      ...document.body.querySelectorAll<HTMLElement>('button[aria-label]'),
    ]
      .map((b) => b.getAttribute('aria-label'))
      .filter((l) => l?.startsWith('Copy MCP URL'));
    expect(labels).toEqual(['Copy MCP URL', 'Copy MCP URL for an app']);
  });
});
