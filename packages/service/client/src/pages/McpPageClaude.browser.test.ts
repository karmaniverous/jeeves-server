/**
 * What the Connect page says of the served plugins, the transcripts and the instance, in real Chromium (spec 3.20 Design 6): the last generation error, with the build still served or none; when the caller's last transcript arrived, a failed filing and the folder link; the instance's version, health and uptime; and a failed load said plainly. The plugins themselves and their setup are in `McpPagePlugins.browser.test.ts`. The server is a set of mocks.
 */
import { describe, expect, it, vi } from 'vitest';

import {
  byTestId,
  KEY,
  keyShown,
  mountPage,
  pageAlert,
  reply,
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

const NO_TRANSCRIPTS = { folder: null, lastAt: null, lastFailed: false };
const ERROR = {
  code: 'SKILL_NAME_CLASH',
  message: 'Two skills are named jeeves-x.',
  at: '2026-12-14T10:00:00.000Z',
};

/** Mount with this dashboard reply and a healthy status. */
async function mountWith(dashboard: unknown): Promise<void> {
  server.mcpKey.mockResolvedValue(reply(KEY));
  server.claudeDashboard.mockResolvedValue(dashboard);
  server.status.mockResolvedValue({
    name: 'jeeves-server',
    version: '3.20.0',
    uptime: 3 * 3600,
    status: 'healthy',
    health: {},
  });
  await mountPage();
  await keyShown();
}

/** A shown element's text, once it shows. */
async function textOf(id: string): Promise<string> {
  await waitFor(() => {
    expect(byTestId(id)).not.toBeNull();
  });
  return byTestId(id)?.textContent ?? '';
}

describe('Claude', () => {
  it('says the previous build is served after a failed generation', async () => {
    await mountWith({
      served: SERVED_PLUGINS,
      error: ERROR,
      transcripts: NO_TRANSCRIPTS,
    });
    const error = await textOf('claude-error');
    expect(error).toContain('the plugin served is the previous build');
    expect(error).toContain('Two skills are named jeeves-x.');
    // It isn't announced: nothing went wrong just now.
    expect(pageAlert()).toBeNull();
  });

  it("gives a non-admin the headline without the operator's message", async () => {
    await mountWith({
      served: SERVED_PLUGINS,
      error: { ...ERROR, message: null },
      transcripts: NO_TRANSCRIPTS,
    });
    const error = await textOf('claude-error');
    expect(error).toBe(
      `The last generation failed, so the plugin served is the previous build. (${new Date(ERROR.at).toLocaleString()})`,
    );
  });

  it('still offers the plugin when the MCP key cannot be loaded', async () => {
    server.mcpKey.mockRejectedValue(new Error('key store offline'));
    server.claudeDashboard.mockResolvedValue({
      served: SERVED_PLUGINS,
      error: null,
      transcripts: NO_TRANSCRIPTS,
    });
    await mountPage();
    expect(await textOf('claude-downloads')).toContain('jeeves-skills');
    expect(await textOf('instance-status')).toContain('Up');
  });

  it('says why no plugin is served', async () => {
    await mountWith({
      served: null,
      error: {
        code: 'missing',
        message: 'Install it with npm install -g.',
        at: ERROR.at,
      },
      transcripts: NO_TRANSCRIPTS,
    });
    expect(await textOf('claude-none')).toContain('serves no Claude plugin');
    expect(await textOf('claude-error')).toContain(
      'The plugin package is not installed on this server. Install it with npm install -g.',
    );
    expect(byTestId('claude-downloads')).toBeNull();
  });

  it("holds the dashboard's error back until the key has loaded", async () => {
    let settle: (value: unknown) => void = () => undefined;
    server.mcpKey.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    server.claudeDashboard.mockRejectedValue(new Error('dashboard offline'));
    await mountPage();
    await waitFor(() => {
      expect(server.claudeDashboard).toHaveBeenCalled();
    });
    // Let the dashboard's rejection land before looking for its error.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(byTestId('claude-load-error')).toBeNull();
    settle(reply(KEY));
    expect(await textOf('claude-load-error')).toBe('dashboard offline');
  });

  it('says plainly when the dashboard cannot be loaded', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    server.claudeDashboard.mockRejectedValue(
      serverError(
        500,
        'SERVER_INTERNAL',
        'The server could not complete the request.',
      ),
    );
    server.status.mockRejectedValue(new Error('offline'));
    await mountPage();
    await keyShown();
    expect(await textOf('claude-load-error')).toContain(
      'The server could not complete the request.',
    );
    expect(await textOf('instance-load-error')).toBe('offline');
    expect(document.body.textContent).not.toContain('Loading...');
    expect(byTestId('transcripts-last')).toBeNull();
  });
});

describe('Saving your conversations', () => {
  it('says none has arrived, without a folder link when no root is set', async () => {
    await mountWith({ served: null, error: null, transcripts: NO_TRANSCRIPTS });
    expect(await textOf('transcripts-last')).toContain(
      'None of yours has arrived yet.',
    );
    expect(byTestId('transcripts-folder')).toBeNull();
  });

  it('says when the last arrived and links the folder', async () => {
    await mountWith({
      served: null,
      error: null,
      transcripts: {
        folder: '/j/domains/claude/ann@example.com/',
        lastAt: '2026-12-14T09:00:00.000Z',
        lastFailed: false,
      },
    });
    expect(await textOf('transcripts-last')).toContain(
      `Last one arrived ${new Date('2026-12-14T09:00:00.000Z').toLocaleString()}.`,
    );
    expect(byTestId('transcripts-folder')?.getAttribute('href')).toBe(
      '/browse/j/domains/claude/ann%40example.com/',
    );
  });

  it('says when filing the last one failed', async () => {
    await mountWith({
      served: null,
      error: null,
      transcripts: { folder: null, lastAt: ERROR.at, lastFailed: true },
    });
    expect(await textOf('transcripts-last')).toContain('filing it failed');
  });
});

describe('This instance', () => {
  it('shows its version, health and uptime', async () => {
    await mountWith({ served: null, error: null, transcripts: NO_TRANSCRIPTS });
    const status = await textOf('instance-status');
    for (const said of ['jeeves-server', '3.20.0', 'Up', 'Running for 3 h'])
      expect(status).toContain(said);
  });
});
