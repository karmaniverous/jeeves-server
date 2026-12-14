/**
 * The MCP page in real Chromium (Decision 35; next-mcp.md, MCP page; T12a): the key is created on first use from the page (never when one exists, and read again after another create's 409), shown masked with reveal and copy (copy always the full key); the connection settings follow the reveal; the user guide is linked, not embedded (#356; its page is in `McpGuidePage.browser.test.ts`); the tool list is the code's selection; the page has the document pages' layout (contents sidebar, scrolling at the window's edge); a missing public origin and a failed load are said plainly. Rotation is in `McpPageRotate.browser.test.ts`. The server is a set of mocks.
 */
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import {
  byTestId,
  click,
  copySnippet,
  control,
  KEY,
  keyShown,
  keyText,
  mountPage,
  pageAlert,
  reply,
  serverError,
  URL,
  setUpMcpPageTests,
  snippetCopyButton,
  snippetText,
  snippetToolbars,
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
      serverError(409, 'SERVER_CONFLICT', 'Config file is being changed'),
    );
    await mountPage();
    await keyShown();
    expect(server.mcpKeyCreate).toHaveBeenCalledTimes(1);
    expect(server.mcpKey).toHaveBeenCalledTimes(2);
    expect(pageAlert()).toBeNull();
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
  it('masks the key everywhere until revealed', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage();
    await keyShown();
    expect(document.body.textContent).not.toContain(KEY);
    await click('Reveal');
    expect(keyText()).toBe(KEY);
    await vi.waitFor(() => {
      expect(snippetText()).toContain(KEY);
    });
    await click('Hide');
    expect(document.body.textContent).not.toContain(KEY);
  });

  it('copies the full key and the full settings while they are masked', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    const writeText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockResolvedValue(undefined);
    await mountPage();
    await keyShown();
    await click('Copy MCP key');
    await click('Cursor');
    await copySnippet('mcpServers');
    expect(writeText.mock.calls).toEqual([
      [KEY],
      [
        JSON.stringify(
          {
            mcpServers: {
              jeeves: { url: URL, headers: { Authorization: `Bearer ${KEY}` } },
            },
          },
          null,
          2,
        ),
      ],
    ]);
    await vi.waitFor(() => {
      expect(control('Copy MCP key')?.textContent).toContain('Copied');
    });
  });
});

describe('the connection settings’ copy button', () => {
  it('says when the clipboard refuses', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(
      new Error('denied'),
    );
    await mountPage();
    await keyShown();
    await copySnippet('curl -sS');
    await vi.waitFor(() => {
      expect(snippetCopyButton()?.title).toBe('Copy failed');
    });
  });

  it('shows once the keyboard reaches it', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage();
    await keyShown();
    await vi.waitFor(() => {
      expect(snippetCopyButton()).toBeDefined();
    });
    const opacity = () => getComputedStyle(snippetToolbars()[0]).opacity;
    await userEvent.unhover(snippetToolbars()[0]);
    await vi.waitFor(() => {
      expect(opacity()).toBe('0');
    });
    snippetCopyButton()?.focus();
    await vi.waitFor(() => {
      expect(opacity()).toBe('1');
    });
  });
});

describe('laid out as the document pages are (#356)', () => {
  /** The page's scrolling area. */
  const main = () => document.body.querySelector('main') as HTMLElement;

  it('lists its title and sections in a contents sidebar that scrolls to them', async () => {
    await page.viewport(1280, 600);
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage();
    await keyShown();
    const entries = [
      ...document.body.querySelectorAll<HTMLElement>('.toc-sidebar nav button'),
    ].filter((b) => b.textContent.trim() !== '');
    expect(entries.map((b) => b.textContent.trim())).toEqual([
      'MCP',
      'Claude',
      'Other MCP clients',
      'Connect your AI client',
      'Connect without a key',
      'Connected apps',
      'Your transcripts',
      'The instance',
      'Using Jeeves from your AI client',
      'The tools your client gets',
    ]);
    expect(
      getComputedStyle(entries[0].closest('aside') as Element).display,
    ).toBe('block');
    const tools = document.getElementById('the-tools-your-client-gets');
    const offset = () =>
      (tools as HTMLElement).getBoundingClientRect().top -
      main().getBoundingClientRect().top;
    expect(offset()).toBeGreaterThan(100);
    await userEvent.click(entries.at(-1) as HTMLElement);
    await vi.waitFor(() => {
      expect(Math.abs(offset() - 16)).toBeLessThan(2);
    });
  });

  /** The contents sidebar's entries. */
  const contents = () =>
    [...document.body.querySelectorAll('.toc-sidebar nav button')]
      .map((b) => b.textContent.trim())
      .filter(Boolean);

  it('says a refusal for want of a session once, with only the title listed', async () => {
    const refused = serverError(
      403,
      'SERVER_FORBIDDEN',
      'Browser session required',
    );
    server.mcpKey.mockRejectedValue(refused);
    server.claudeDashboard.mockRejectedValue(refused);
    await mountPage();
    await vi.waitFor(() => {
      expect(pageAlert()).not.toBeNull();
      expect(contents()).toEqual(['MCP']);
    });
    expect(
      document.body.textContent.match(/Browser session required/g),
    ).toHaveLength(1);
    expect(document.getElementById('claude')).toBeNull();
  });

  it('lists the sections that load on their own when the key cannot load', async () => {
    server.mcpKey.mockRejectedValue(new Error('key store offline'));
    await mountPage();
    await vi.waitFor(() => {
      expect(pageAlert()).not.toBeNull();
      expect(contents()).toEqual([
        'MCP',
        'Claude',
        'Your transcripts',
        'The instance',
      ]);
    });
  });

  it('is one reading card of document text: title and sections, no boxes', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage();
    await keyShown();
    const card = document.body.querySelector('article.prose') as HTMLElement;
    expect(card.querySelector('h1')?.textContent).toBe('MCP');
    const sections = [...card.querySelectorAll('section')];
    expect(sections.map((x) => x.querySelector('h2')?.textContent)).toEqual([
      'Claude',
      'Other MCP clients',
      'Connect your AI client',
      'Connect without a key',
      'Connected apps',
      'Your transcripts',
      'The instance',
      'Using Jeeves from your AI client',
      'The tools your client gets',
    ]);
    for (const section of sections)
      expect(getComputedStyle(section).borderTopWidth).toBe('0px');
    const size = (selector: string) =>
      parseFloat(
        getComputedStyle(card.querySelector(selector) as Element).fontSize,
      );
    expect(size('h1')).toBeGreaterThan(size('h2'));
    expect(size('h2')).toBeGreaterThan(size('section p'));
    expect(
      getComputedStyle(card.querySelector('section p') as Element).color,
    ).toBe(
      getComputedStyle(
        document.body.querySelector('.text-foreground') as Element,
      ).color,
    );
  });

  it('scrolls at the window’s edge, not beside a centred column', async () => {
    await page.viewport(1280, 600);
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage();
    await keyShown();
    expect(main().scrollHeight).toBeGreaterThan(main().clientHeight);
    expect(main().getBoundingClientRect().right).toBe(window.innerWidth);
    expect(main().getBoundingClientRect().left).toBe(0);
  });
});

describe('what the page says', () => {
  it('links to the user guide, its own page', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage();
    await keyShown();
    expect(byTestId('mcp-guide-link')?.getAttribute('href')).toBe(
      '/mcp-key/guide',
    );
  });

  it('lists the tools from the code’s selection', async () => {
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage();
    await keyShown();
    const tools = [
      ...(byTestId('mcp-tools')?.querySelectorAll('code') ?? []),
    ].map((c) => c.textContent);
    expect(tools).toHaveLength(23);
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
    await vi.waitFor(() => {
      expect(snippetText()).toContain('https://<this server>/mcp');
    });
  });

  it.each([
    [
      'another failure, without the session hint',
      serverError(
        500,
        'SERVER_INTERNAL',
        'The server could not complete the request.',
      ),
      'The server could not complete the request.',
    ],
    [
      'no browser session, with the hint',
      serverError(403, 'SERVER_FORBIDDEN', 'Browser session required'),
      'Browser session required. Your MCP key is shown only to an insider signed in in the browser.',
    ],
  ])('says why loading failed: %s', async (_name, error, text) => {
    server.mcpKey.mockRejectedValue(error);
    await mountPage();
    await vi.waitFor(() => {
      expect(pageAlert()).toBe(text);
    });
    expect(server.mcpKeyCreate).not.toHaveBeenCalled();
    expect(byTestId('mcp-key')).toBeNull();
  });
});
