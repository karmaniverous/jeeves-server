/**
 * Rotate MCP key on the MCP page in real Chromium (Decision 35; next-mcp.md, MCP page; T12a): it rotates only once confirmed and then shows the new key, which the connection settings then copy; a failure keeps the dialog open with the reason, which a reopened dialog no longer shows; the dialog can't be closed while the rotation runs. The server is a set of mocks.
 */
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import {
  click,
  confirmRotate,
  copySnippet,
  control,
  dialog,
  dialogAlert,
  KEY,
  keyShown,
  keyText,
  mountPage,
  NEW_KEY,
  reply,
  serverError,
  setUpMcpPageTests,
  snippetToolbars,
  URL,
} from '@/test/mcpPageHarness';

const server = vi.hoisted(() => ({
  mcpKey: vi.fn(),
  mcpKeyCreate: vi.fn(),
  mcpKeyRotate: vi.fn(),
  grants: vi.fn(() => Promise.resolve([])),
  grantRevoke: vi.fn(),
  authStatus: vi.fn(),
  claudeDashboard: vi.fn(() =>
    Promise.resolve({
      served: null,
      error: null,
      transcripts: { folder: null, lastAt: null, lastFailed: false },
    }),
  ),
  status: vi.fn(() =>
    Promise.resolve({
      name: 'jeeves-server',
      version: '3.20.0',
      uptime: 120,
      status: 'healthy',
      health: {},
    }),
  ),
}));
vi.mock('@/lib/server', () => ({ server, client: server }));

setUpMcpPageTests();

const busy = () => serverError(409, 'SERVER_CONFLICT', 'Config file is busy');

describe('Rotate MCP key', () => {
  it('rotates only once confirmed, then shows the new key', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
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
    await confirmRotate();
    await vi.waitFor(() => {
      expect(keyText().startsWith('f9e8')).toBe(true);
    });
    expect(server.mcpKeyRotate).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeNull();
  });

  it('copies the new key from the connection settings after a rotation', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    server.mcpKeyRotate.mockResolvedValue(reply(NEW_KEY));
    const writeText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockResolvedValue(undefined);
    await mountPage();
    await keyShown();
    await click('Cursor');
    await copySnippet('mcpServers');
    await click('Rotate MCP key');
    await confirmRotate();
    await vi.waitFor(() => {
      expect(keyText().startsWith('f9e8')).toBe(true);
    });
    // The masked snippet shows the new key's first characters once mounted again.
    await copySnippet('f9e8');
    // The old key's copy button went with its editor.
    expect(snippetToolbars()).toHaveLength(1);
    expect(writeText.mock.calls.at(-1)).toEqual([
      JSON.stringify(
        {
          mcpServers: {
            jeeves: {
              url: URL,
              headers: { Authorization: `Bearer ${NEW_KEY}` },
            },
          },
        },
        null,
        2,
      ),
    ]);
  });

  it('keeps the dialog open with the reason when rotation fails', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    server.mcpKeyRotate.mockRejectedValue(busy());
    await mountPage();
    await keyShown();
    await click('Rotate MCP key');
    await confirmRotate();
    // The reason shows in the dialog itself, which covers the page.
    await vi.waitFor(() => {
      expect(dialogAlert()).toBe('Config file is busy');
    });
    expect(keyText().startsWith('a1b2')).toBe(true);
    // Cancelled and reopened, the dialog starts without the old reason.
    await click('Cancel');
    await click('Rotate MCP key');
    expect(dialogAlert()).toBeNull();
  });

  it('cannot be closed mid-rotation, and shows the outcome', async () => {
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
    await confirmRotate();
    await vi.waitFor(() => {
      expect(control('Cancel')?.hasAttribute('disabled')).toBe(true);
    });
    await userEvent.keyboard('{Escape}');
    expect(dialog()?.getAttribute('data-state')).toBe('open');
    fail(busy());
    await vi.waitFor(() => {
      expect(dialogAlert()).toBe('Config file is busy');
    });
  });
});
