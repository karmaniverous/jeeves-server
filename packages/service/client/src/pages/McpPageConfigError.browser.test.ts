/**
 * The Connect page's warning about a config file that can't be loaded, in real Chromium (3.22 Design 9, issue #402): what is wrong, and nothing when the server reports no error (as it does for an insider with scopes). The server is a set of mocks.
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

it('says why the config file is not loaded, and since when', async () => {
  await mountWith({
    configError: {
      message: 'Invalid configuration:\n  - port: Invalid input',
      at: '2026-12-25T03:00:00.000Z',
    },
  });
  const warning = byTestId('config-error');
  expect(warning?.textContent).toContain('keeps running on its earlier');
  expect(warning?.querySelector('pre')?.textContent).toBe(
    'Invalid configuration:\n  - port: Invalid input',
  );
  expect(warning?.querySelector('time')?.dateTime).toBe(
    '2026-12-25T03:00:00.000Z',
  );
});

it('shows no warning while the config file is fine', async () => {
  await mountWith({});
  expect(byTestId('config-error')).toBeNull();
});
