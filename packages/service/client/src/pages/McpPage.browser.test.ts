/**
 * The MCP page in real Chromium (Decision 35; next-mcp.md, MCP page; T12a): the key is created on first use from the page (never when one exists), shown masked with reveal and copy (copy always the full key), rotated only after a confirmation; the connection settings and the guide follow the reveal; the tool list is the code's selection; a missing public origin and a refused call are said plainly. The server is a set of mocks.
 */
import { ServerError } from '@karmaniverous/jeeves-server-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import {
  createElement,
  MemoryRouter,
  mountComponent,
} from '@/test/reactHarness';

const server = vi.hoisted(() => ({
  mcpKey: vi.fn(),
  mcpKeyCreate: vi.fn(),
  mcpKeyRotate: vi.fn(),
  publicContent: vi.fn(),
  authStatus: vi.fn(),
}));
vi.mock('@/lib/server', () => ({ server, client: server }));

const { McpPage } = await import('./McpPage');
const { loadOrCreateMcpKey } = await import('@/hooks/useMcpKey');

const KEY = 'a1b2'.padEnd(64, 'c');
const NEW_KEY = 'f9e8'.padEnd(64, 'd');
const URL = 'https://jeeves.test/mcp';
const reply = (key: string | null, url: string | null = URL) => ({
  key,
  createdAt: key ? '2026-12-03T10:00:00.000Z' : null,
  url,
});
const GUIDE =
  '<h1>Using Jeeves</h1><p>Endpoint <code>YOUR_MCP_URL</code></p><pre><code>curl -H "Authorization: Bearer YOUR_MCP_KEY" YOUR_SERVER_URL/api/upload/x</code></pre>';

let unmount: () => Promise<void> = () => Promise.resolve();

beforeEach(() => {
  server.publicContent.mockResolvedValue({ type: 'markdown', html: GUIDE });
});

afterEach(async () => {
  await unmount();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

/** Mount the page in the document. */
async function mountPage() {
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

const byTestId = (id: string) =>
  document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const keyText = () => byTestId('mcp-key')?.textContent ?? '';
const control = (label: string) =>
  [...document.body.querySelectorAll<HTMLElement>('button, [role="tab"]')].find(
    (el) =>
      el.textContent.trim() === label ||
      el.getAttribute('aria-label') === label,
  );
const dialog = () => document.body.querySelector('[role="alertdialog"]');

/** Wait for the key card. */
async function keyShown() {
  await vi.waitFor(() => {
    expect(byTestId('mcp-key')).not.toBeNull();
  });
}

async function click(label: string) {
  await vi.waitFor(() => {
    expect(control(label)).toBeDefined();
  });
  await userEvent.click(control(label) as HTMLElement);
}

describe('key on first use', () => {
  it('creates the key from the page when there is none', async () => {
    server.mcpKey.mockResolvedValue(reply(null));
    server.mcpKeyCreate.mockResolvedValue(reply(KEY));
    await mountPage();
    await keyShown();
    expect(server.mcpKeyCreate).toHaveBeenCalledTimes(1);
    expect(keyText()).toBe(`a1b2${'•'.repeat(60)}`);
  });

  it('reads the key again when another create held the config file (409)', async () => {
    server.mcpKey
      .mockResolvedValueOnce(reply(null))
      .mockResolvedValueOnce(reply(KEY));
    server.mcpKeyCreate.mockRejectedValueOnce(
      new ServerError({
        status: 409,
        code: 'SERVER_CONFLICT',
        message: 'Config file is being changed by another write',
      }),
    );
    await mountPage();
    await keyShown();
    expect(server.mcpKeyCreate).toHaveBeenCalledTimes(1);
    expect(server.mcpKey).toHaveBeenCalledTimes(2);
    expect(document.body.querySelector('[role="alert"]')).toBeNull();
  });

  it('creates nothing when a key exists', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage();
    await keyShown();
    expect(server.mcpKeyCreate).not.toHaveBeenCalled();
    expect(byTestId('mcp-url')?.textContent).toBe(URL);
  });
});

describe('reveal and copy', () => {
  beforeEach(() => {
    server.mcpKey.mockResolvedValue(reply(KEY));
  });

  it('masks the key everywhere until revealed', async () => {
    await mountPage();
    await keyShown();
    await vi.waitFor(() => {
      expect(byTestId('mcp-guide')).not.toBeNull();
    });
    expect(document.body.textContent).not.toContain(KEY);
    await click('Reveal');
    expect(keyText()).toBe(KEY);
    expect(byTestId('mcp-snippet')?.textContent).toContain(KEY);
    expect(byTestId('mcp-guide')?.textContent).toContain(
      `Bearer ${KEY}" https://jeeves.test/api/upload/x`,
    );
    await click('Hide');
    expect(document.body.textContent).not.toContain(KEY);
  });

  it('copies the full key and the full settings while they are masked', async () => {
    const writeText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockResolvedValue(undefined);
    await mountPage();
    await keyShown();
    await click('Copy MCP key');
    await click('Claude Code');
    await click('Copy the Claude Code settings');
    expect(writeText.mock.calls).toEqual([
      [KEY],
      [
        `claude mcp add --transport http --scope user jeeves ${URL} --header "Authorization: Bearer ${KEY}"`,
      ],
    ]);
    await vi.waitFor(() => {
      expect(control('Copy MCP key')?.textContent).toContain('Copied');
    });
  });
});

describe('rotate', () => {
  beforeEach(() => {
    server.mcpKey.mockResolvedValue(reply(KEY));
  });

  it('rotates only once confirmed, then shows the new key', async () => {
    server.mcpKeyRotate.mockResolvedValue(reply(NEW_KEY));
    await mountPage();
    await keyShown();
    await click('Rotate MCP key');
    expect(dialog()?.textContent).toContain(
      'Every MCP client you connected stops working until you give it the new key.',
    );
    await click('Cancel');
    expect(server.mcpKeyRotate).not.toHaveBeenCalled();
    await click('Rotate MCP key');
    const confirm = [
      ...(dialog()?.querySelectorAll<HTMLElement>('button') ?? []),
    ].find((b) => b.textContent.trim() === 'Rotate MCP key');
    await userEvent.click(confirm as HTMLElement);
    await vi.waitFor(() => {
      expect(keyText().startsWith('f9e8')).toBe(true);
    });
    expect(server.mcpKeyRotate).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeNull();
  });

  it('keeps the dialog open with the reason when rotation fails', async () => {
    server.mcpKeyRotate.mockRejectedValue(
      new ServerError({
        status: 409,
        code: 'SERVER_CONFLICT',
        message: 'Config file is busy',
      }),
    );
    await mountPage();
    await keyShown();
    await click('Rotate MCP key');
    const confirm = [
      ...(dialog()?.querySelectorAll<HTMLElement>('button') ?? []),
    ].find((b) => b.textContent.trim() === 'Rotate MCP key');
    await userEvent.click(confirm as HTMLElement);
    // The reason shows in the dialog itself, which covers the page.
    await vi.waitFor(() => {
      expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe(
        'Config file is busy',
      );
    });
    expect(keyText().startsWith('a1b2')).toBe(true);
    // Cancelled and reopened, the dialog starts without the old reason.
    await click('Cancel');
    await click('Rotate MCP key');
    expect(dialog()?.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('rotate: the dialog stays while it runs', () => {
  it('cannot be cancelled mid-rotation, and shows the outcome', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    let fail: (e: unknown) => void = () => undefined;
    server.mcpKeyRotate.mockReturnValue(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    await mountPage();
    await keyShown();
    await click('Rotate MCP key');
    const confirm = [
      ...(dialog()?.querySelectorAll<HTMLElement>('button') ?? []),
    ].find((b) => b.textContent.trim() === 'Rotate MCP key');
    await userEvent.click(confirm as HTMLElement);
    await vi.waitFor(() => {
      expect(control('Cancel')?.hasAttribute('disabled')).toBe(true);
    });
    await userEvent.keyboard('{Escape}');
    expect(dialog()).not.toBeNull();
    fail(
      new ServerError({
        status: 409,
        code: 'SERVER_CONFLICT',
        message: 'Config file is busy',
      }),
    );
    await vi.waitFor(() => {
      expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe(
        'Config file is busy',
      );
    });
  });
});

describe('what the page says', () => {
  it('lists the tools from the code’s selection', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage();
    await keyShown();
    const tools = [
      ...(byTestId('mcp-tools')?.querySelectorAll('code') ?? []),
    ].map((c) => c.textContent);
    expect(tools).toHaveLength(20);
    expect(tools).toContain('server_guide');
    expect(tools).toContain('server_path_delete');
  });

  it('says when the server knows no public URL, and uses a placeholder', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY, null));
    await mountPage();
    await keyShown();
    expect(
      document.body.querySelector('[role="status"]')?.textContent,
    ).toContain('no public URL configured');
    expect(byTestId('mcp-snippet')?.textContent).toContain(
      'https://<this server>/mcp',
    );
  });

  it('says why loading failed, without the session hint for another failure', async () => {
    server.mcpKey.mockRejectedValue(
      new ServerError({
        status: 500,
        code: 'SERVER_INTERNAL',
        message: 'The server could not complete the request.',
      }),
    );
    await mountPage();
    await vi.waitFor(() => {
      expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
        'The server could not complete the request.',
      );
    });
  });

  it('loadOrCreateMcpKey gives up after three conflicts and rethrows the 409', async () => {
    server.mcpKey.mockResolvedValue(reply(null));
    server.mcpKeyCreate.mockRejectedValue(
      new ServerError({
        status: 409,
        code: 'SERVER_CONFLICT',
        message: 'Config file is being changed by another write',
      }),
    );
    await expect(loadOrCreateMcpKey(0)).rejects.toMatchObject({
      code: 'SERVER_CONFLICT',
    });
    expect(server.mcpKeyCreate).toHaveBeenCalledTimes(3);
    expect(server.mcpKey).toHaveBeenCalledTimes(3);
  });

  it('says why when the key is refused (no browser session)', async () => {
    server.mcpKey.mockRejectedValue(
      new ServerError({
        status: 403,
        code: 'SERVER_FORBIDDEN',
        message: 'Browser session required',
      }),
    );
    await mountPage();
    await vi.waitFor(() => {
      expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
        'Browser session required. Your MCP key is shown only to an insider signed in in the browser.',
      );
    });
    expect(server.mcpKeyCreate).not.toHaveBeenCalled();
    expect(byTestId('mcp-key')).toBeNull();
  });
});
