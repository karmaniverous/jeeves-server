/**
 * The Connect page's plugin list and contents sidebar in real Chromium, for a reader with `jeeves-admin` and one without: the list and its heading count the plugins the reader can have; the contents name every heading of the page, in its order, and nothing the page doesn't show; an entry scrolls to its heading at the first click, although the code blocks above it change height on the way; and an entry with subheads collapses. The server is a set of mocks.
 */
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import type { ClaudeDashboard } from '@/lib/claudeDashboard';
import { pageContents } from '@/lib/mcpSections';
import {
  byTestId,
  control,
  KEY,
  keyShown,
  mountPage,
  NO_PLUGIN_DASHBOARD,
  reply,
  SERVED_ADMIN,
  SERVED_PLUGINS,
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

const ERROR = {
  code: 'TOOLS_OUT_OF_RANGE',
  message: 'jeeves-tools 0.12.0 is not supported.',
  at: '2026-12-25T03:00:00.000Z',
};

const TWO = { ...NO_PLUGIN_DASHBOARD, served: SERVED_PLUGINS };
const THREE = { ...TWO, admin: { served: SERVED_ADMIN } };

/** Mount the page with this dashboard, and wait until all of it shows. */
async function mountWith(dashboard: ClaudeDashboard): Promise<void> {
  await page.viewport(1280, 600);
  server.mcpKey.mockResolvedValue(reply(KEY));
  server.claudeDashboard.mockResolvedValue(dashboard);
  await mountPage();
  await keyShown();
  await waitFor(() => {
    expect(
      byTestId(dashboard.served ? 'claude-downloads' : 'claude-none'),
    ).not.toBeNull();
  });
}

/** The page's headings: level and id (a section carries its heading's). */
const headings = () =>
  [
    ...document.body.querySelectorAll<HTMLElement>(
      'article :is(h1, h2, h3, h4)',
    ),
  ].map((h) => ({
    level: Number(h.tagName[1]),
    slug: h.id || h.parentElement?.id,
  }));

/** The contents sidebar's entries. */
const entries = () =>
  [...document.body.querySelectorAll('.toc-sidebar nav button')]
    .map((b) => b.textContent.trim())
    .filter(Boolean);

const pluginsHeading = () =>
  document.getElementById('claude-plugins')?.textContent;

it('lists jeeves-admin with the others for a reader who can have it', async () => {
  await mountWith(THREE);
  expect(pluginsHeading()).toBe('The three plugins');
  expect(byTestId('claude-downloads')?.children).toHaveLength(3);
  const links = [...byTestId('admin-plugin')!.querySelectorAll('a')];
  expect(links.map((a) => a.getAttribute('href'))).toEqual([
    SERVED_ADMIN.pluginUrl,
    '#claude-jeeves-admin',
  ]);
  expect(document.getElementById('claude-jeeves-admin')).not.toBeNull();
});

it('lists two, with no trace of it, for a reader the server doesn’t tell', async () => {
  await mountWith(TWO);
  expect(pluginsHeading()).toBe('The two plugins');
  expect(byTestId('claude-downloads')?.children).toHaveLength(2);
  expect(document.body.textContent).not.toMatch(/jeeves-(admin|tools)/);
});

it('lists two for an administrator while it can’t be offered', async () => {
  await mountWith({ ...TWO, admin: { served: null, error: ERROR } });
  expect(pluginsHeading()).toBe('The two plugins');
  expect(byTestId('admin-plugin')).toBeNull();
  expect(entries()).toEqual(
    expect.arrayContaining(['The two plugins', 'jeeves-admin']),
  );
});

it.each<[string, ClaudeDashboard]>([
  ['three plugins', THREE],
  ['two plugins', TWO],
  ['no plugin of its own but jeeves-admin', { ...THREE, served: null }],
  ['no plugin', NO_PLUGIN_DASHBOARD],
])(
  'names every heading of the page in the contents: %s',
  async (_, dashboard) => {
    await mountWith(dashboard);
    const contents = pageContents(true, true, dashboard);
    expect(contents.map(({ level, slug }) => ({ level, slug }))).toEqual(
      headings(),
    );
    expect(entries()).toEqual(contents.map(({ text }) => text));
  },
);

it('scrolls to a heading at the first click', async () => {
  await mountWith(THREE);
  const main = document.body.querySelector('main')!;
  const height = main.scrollHeight;
  await userEvent.click(control('The tools your client gets')!);
  const offset = () =>
    document
      .getElementById('the-tools-your-client-gets')!
      .getBoundingClientRect().top - main.getBoundingClientRect().top;
  await waitFor(() => {
    expect(Math.abs(offset() - 16)).toBeLessThan(2);
  });
  // The case this guards: what is above the heading changed height.
  expect(main.scrollHeight).not.toBe(height);
});

it('collapses an entry’s subheads, and shows them again', async () => {
  await mountWith(THREE);
  const all = entries();
  const toggle = control('Subheads of Set up')!;
  expect(toggle.ariaExpanded).toBe('true');
  await userEvent.click(toggle);
  expect(toggle.ariaExpanded).toBe('false');
  expect(all.filter((e) => !entries().includes(e))).toEqual([
    'Team Owner',
    'Team member',
    'Own plan, sharing',
    'Own plan, not sharing',
  ]);
  await userEvent.click(toggle);
  expect(entries()).toEqual(all);
});
