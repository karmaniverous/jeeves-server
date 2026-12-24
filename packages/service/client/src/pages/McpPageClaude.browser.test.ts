/**
 * The Connect page's dashboard sections in real Chromium (spec 3.20 Design 6; Claude plugin spec Decision 75): **Claude** with both zips and what each holds, a setup for each reader (the Owner, a member, one person with or without transcripts, the last with the instance's MCP address), the marketplace URL with Claude Code's commands and where a URL marketplace can be added, cloud environments with the Default, the versions served, and the last generation error (with the build still served, or none served); **Your transcripts** with when the last arrived, a failed filing and the folder link; **The instance** with version, health and uptime; a failed load said plainly. The server is a set of mocks.
 */
import { describe, expect, it, vi } from 'vitest';

import { MCP_SECTIONS } from '@/lib/mcpSections';
import {
  byTestId,
  KEY,
  keyShown,
  mountPage,
  reply,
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

const MARKET = 'https://jeeves.test/claude/marketplace.json';
const SERVED = {
  publicHost: 'jeeves.test',
  marketplaceUrl: MARKET,
  plugin: { name: 'jeeves-jeeves-test', version: '0.1.0+abcd1234' },
  skills: { name: 'jeeves-skills', version: '0.1.0+ef567890' },
  pluginUrl: 'https://jeeves.test/claude/jeeves-jeeves-test-0.1.0+abcd1234.zip',
  skillsUrl: 'https://jeeves.test/claude/jeeves-skills-0.1.0+ef567890.zip',
};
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
  it('offers both zips, the Owner route, the marketplace and the versions', async () => {
    await mountWith({
      served: SERVED,
      error: null,
      transcripts: NO_TRANSCRIPTS,
    });
    const downloads = await textOf('claude-downloads');
    expect(downloads).toContain('jeeves-jeeves-test (0.1.0+abcd1234)');
    expect(downloads).toContain('jeeves-skills (0.1.0+ef567890)');
    expect(downloads).toContain(
      'Download jeeves-jeeves-test-0.1.0+abcd1234.zip',
    );
    expect(downloads).toContain('Download jeeves-skills-0.1.0+ef567890.zip');
    const links = [
      ...(byTestId('claude-downloads')?.querySelectorAll('a') ?? []),
    ];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      SERVED.pluginUrl,
      SERVED.skillsUrl,
    ]);
    expect(links.every((a) => a.hasAttribute('download'))).toBe(true);
    const text = document.body.textContent;
    expect(text).toContain('one jeeves-skills plugin for all of them');
    expect(text).toContain('downloads a .zip file');
    expect(byTestId('claude-setup-owner')?.textContent).toContain(
      'Upload a plugin',
    );
    expect(byTestId('claude-setup-owner')?.textContent).toContain(
      'only an Owner can add it',
    );
    expect(byTestId('claude-setup-member')?.textContent).toContain(
      'Sign in to the connector',
    );
    expect(byTestId('claude-setup-individual')?.textContent).toContain(
      'share_transcripts',
    );
    expect(byTestId('claude-setup-connector')?.textContent).toContain(
      'Upload jeeves-skills only',
    );
    expect(byTestId('claude-mcp-url')?.textContent).toBe(
      'https://jeeves.test/mcp',
    );
    expect(byTestId('claude-cloud')?.textContent).toContain(
      'Your Default environment always needs setting up.',
    );
    expect(byTestId('claude-cloud')?.textContent).toContain(
      'network secret for host jeeves.test',
    );
    const settings = byTestId('claude-cloud-settings');
    expect(settings?.children).toHaveLength(4);
    expect(settings?.textContent).toContain('Full (recommended)');
    expect(settings?.textContent).toContain('JEEVES_SHARE_TRANSCRIPTS=true');
    expect(settings?.textContent).toContain(
      'JEEVES_TRANSCRIPT_PROJECTS=/home/user',
    );
    expect(text).toContain("The desktop app can't");
    expect(byTestId('claude-marketplace-url')?.textContent).toBe(MARKET);
    await waitFor(() => {
      expect(byTestId('claude-code-install')?.textContent).toContain(
        `/plugin marketplace add ${MARKET}`,
      );
    });
    expect(byTestId('claude-code-install')?.textContent).not.toContain(
      'claude plugin',
    );
    await waitFor(() => {
      expect(byTestId('claude-code-install-shell')?.textContent).toContain(
        `claude plugin marketplace add ${MARKET}`,
      );
    });
    // Every in-page link of the section leads to an element on the page.
    const anchors = [
      ...(document
        .getElementById(MCP_SECTIONS.claude.slug)
        ?.querySelectorAll('a[href^="#"]') ?? []),
    ].map((a) => a.getAttribute('href')?.slice(1) ?? '');
    expect(anchors.length).toBeGreaterThan(0);
    expect(anchors.filter((id) => !document.getElementById(id))).toEqual([]);
    expect(byTestId('claude-code-install')?.textContent).toContain(
      '/plugin install jeeves-skills@jeeves-jeeves-test',
    );
    expect(byTestId('claude-error')).toBeNull();
    expect(byTestId('claude-none')).toBeNull();
  });

  it('says the previous build is served after a failed generation', async () => {
    await mountWith({
      served: SERVED,
      error: ERROR,
      transcripts: NO_TRANSCRIPTS,
    });
    const error = await textOf('claude-error');
    expect(error).toContain('the plugin served is the previous build');
    expect(error).toContain('Two skills are named jeeves-x.');
  });

  it("gives a non-admin the headline without the operator's message", async () => {
    await mountWith({
      served: SERVED,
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
      served: SERVED,
      error: null,
      transcripts: NO_TRANSCRIPTS,
    });
    await mountPage();
    expect(await textOf('claude-downloads')).toContain('jeeves-skills');
    expect(await textOf('instance-status')).toContain('healthy');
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
    expect(byTestId('transcripts-last')).toBeNull();
  });
});

describe('Your transcripts', () => {
  it('says none has arrived, without a folder link when no root is set', async () => {
    await mountWith({ served: null, error: null, transcripts: NO_TRANSCRIPTS });
    expect(await textOf('transcripts-last')).toContain(
      'No transcript of yours has arrived yet.',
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
      `Your last transcript arrived ${new Date('2026-12-14T09:00:00.000Z').toLocaleString()}.`,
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

describe('The instance', () => {
  it('shows its version, health and uptime', async () => {
    await mountWith({ served: null, error: null, transcripts: NO_TRANSCRIPTS });
    expect(await textOf('instance-status')).toBe(
      'jeeves-server 3.20.0: healthy, up 3 h.',
    );
  });
});
