/**
 * The MCP page's contents sidebar in real Chromium: its height limit matches the header as measured (#357 review: the page sets it from a constant, so this fails if the header's height ever moves away from it). The server is a set of mocks.
 */
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import {
  KEY,
  keyShown,
  mountPage,
  reply,
  setUpMcpPageTests,
} from '@/test/mcpPageHarness';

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

it('limits the contents sidebar by the header’s measured height', async () => {
  await page.viewport(1280, 600);
  server.mcpKey.mockResolvedValue(reply(KEY));
  await mountPage();
  await keyShown();
  const header = document.body.querySelector('header');
  const sidebar = document.body.querySelector<HTMLElement>('.toc-sidebar');
  if (!header || !sidebar) throw new Error('no header or sidebar');
  const height = header.getBoundingClientRect().height;
  expect(height).toBeGreaterThan(0);
  expect(Number.parseFloat(getComputedStyle(sidebar).maxHeight)).toBeCloseTo(
    window.innerHeight - height - 32,
    0,
  );
});
