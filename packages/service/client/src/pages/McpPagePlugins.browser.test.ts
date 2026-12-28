/**
 * The Connect page's **Plugins** and **Set up Claude** cards in real Chromium (spec 3.20 Design 6; spec 3.22 Designs 5 and 6): the plugins a reader can have, each with its version, its zip and what it contains; a tab for each setup that applies to them, `jeeves-admin`'s only where it is offered; and the links from one setup to another. The server is a set of mocks.
 */
import { expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import type { ClaudeDashboard } from '@/lib/claudeDashboard';
import {
  byTestId,
  click,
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

const SETUPS = [
  'Your own plan',
  'Team member',
  'Team Owner',
  'Claude Code',
  'Cloud environments',
];

/** Mount the page with this dashboard, and wait until it shows. */
async function mountWith(dashboard: ClaudeDashboard): Promise<void> {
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

/** The zips on offer. */
const zips = () =>
  [
    ...(byTestId('claude-downloads')?.querySelectorAll('a[download]') ?? []),
  ].map((a) => a.getAttribute('href'));

/** The tabs of the setup card. */
const setups = () =>
  [...document.body.querySelectorAll('#connect-panel-claude [role="tab"]')].map(
    (tab) => tab.textContent,
  );

it('offers each plugin with its version, and says what each contains on request', async () => {
  await mountWith(THREE);
  expect(zips()).toEqual([
    SERVED_PLUGINS.pluginUrl,
    SERVED_PLUGINS.skillsUrl,
    SERVED_ADMIN.pluginUrl,
  ]);
  const rows = [...byTestId('claude-downloads')!.children];
  for (const [n, { name, version }] of [
    SERVED_PLUGINS.plugin,
    SERVED_PLUGINS.skills,
    SERVED_ADMIN,
  ].entries()) {
    expect(rows[n].textContent).toContain(name);
    expect(rows[n].textContent).toContain(version);
  }
  const expanded = () => control('What each plugin contains')?.ariaExpanded;
  expect([byTestId('claude-contents'), expanded()]).toEqual([null, 'false']);
  await click('What each plugin contains');
  expect(byTestId('claude-contents')?.children).toHaveLength(3);
  expect(expanded()).toBe('true');
  expect(byTestId('claude-none')).toBeNull();
});

it('shows no trace of jeeves-admin to a reader the server doesn’t tell', async () => {
  await mountWith(TWO);
  expect(zips()).toHaveLength(2);
  expect(document.body.textContent).not.toMatch(/jeeves-(admin|tools)/);
});

it.each<[string, ClaudeDashboard, string[]]>([
  ['three plugins', THREE, [...SETUPS, 'jeeves-admin']],
  ['two plugins', TWO, SETUPS],
  [
    'two, while jeeves-admin can’t be offered',
    { ...TWO, admin: { served: null, error: ERROR } },
    SETUPS,
  ],
  ['no plugin', NO_PLUGIN_DASHBOARD, []],
])('has a tab for each setup: %s', async (_, dashboard, expected) => {
  await mountWith(dashboard);
  expect(setups()).toEqual(expected);
});

it('opens the setup of each tab, and one from another', async () => {
  await mountWith(THREE);
  for (const [label, id, step] of [
    ['Team member', 'member', 'Get both plugins'],
    ['Claude Code', 'code', '/plugin'],
    ['jeeves-admin', 'admin', SERVED_ADMIN.name],
    ['Your own plan', 'own', 'Never save them'],
    ['Team Owner', 'owner', 'Organization settings'],
  ]) {
    await click(label);
    expect(byTestId(`claude-setup-${id}`)?.textContent).toContain(step);
  }
  const link = (text: string) =>
    [...byTestId('claude-setup-owner')!.querySelectorAll('button')].find(
      (b) => b.textContent === text,
    )!;
  await userEvent.click(link("the member's steps"));
  expect(byTestId('claude-setup-member')).not.toBeNull();
  expect(document.activeElement).toBe(control('Team member'));
  await click('Team Owner');
  await userEvent.click(link('Cloud environments'));
  expect(byTestId('claude-setup-cloud')?.textContent).toContain(
    SERVED_PLUGINS.publicHost,
  );
  expect(document.activeElement).toBe(control('Cloud environments'));
});

it('gives Claude Code’s commands for a session and the shell', async () => {
  await mountWith(TWO);
  await click('Claude Code');
  const commands = (id: string) => byTestId(id)?.textContent ?? '';
  const add = (command: string) =>
    `${command} marketplace add ${SERVED_PLUGINS.marketplaceUrl}`;
  expect(commands('claude-marketplace-url')).toBe(
    SERVED_PLUGINS.marketplaceUrl,
  );
  await waitFor(() => {
    expect(commands('claude-code-install')).toContain(add('/plugin'));
    expect(commands('claude-code-install-shell')).toContain(
      add('claude plugin'),
    );
  });
});
