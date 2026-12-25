/**
 * The Connect page's notice of retired settings in real Chromium (3.22 Design 8, Decision 215): each setting the server names, with why it no longer does anything, and nothing when the server names none (as it does for an insider with scopes). The server is a set of mocks.
 */
import { expect, it, vi } from 'vitest';

import {
  byTestId,
  KEY,
  keyShown,
  mountPage,
  NO_PLUGIN_DASHBOARD,
  reply,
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

/** Mount the page with these facts, and wait until it shows them. */
async function mountWith(extra: object): Promise<void> {
  server.mcpKey.mockResolvedValue(reply(KEY));
  server.claudeDashboard.mockResolvedValue({
    ...NO_PLUGIN_DASHBOARD,
    ...extra,
  });
  await mountPage();
  await keyShown();
  await waitFor(() => {
    expect(byTestId('claude-none')).not.toBeNull();
  });
}

it('names each retired setting and says it can be deleted', async () => {
  await mountWith({
    deprecatedSettings: [
      { key: 'mcp.scopes', reason: 'It no longer limits what MCP reaches.' },
    ],
  });
  const notice = byTestId('deprecated-settings')?.textContent;
  expect(notice).toContain('You can delete them');
  expect(notice).toContain('mcp.scopes: It no longer limits what MCP reaches.');
});

it('shows no notice when the server names none', async () => {
  await mountWith({});
  expect(byTestId('deprecated-settings')).toBeNull();
});
