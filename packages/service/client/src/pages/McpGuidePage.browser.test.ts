/**
 * The Connect user guide's page in real Chromium (#356; next-mcp.md, MCP page): the guide is a document like the other document pages (contents sidebar, body text in the theme's colour), filled with the server's URL and the caller's masked key; the key is only read, never created; a caller whose key can't be read gets the guide with its placeholders; the Connect breadcrumb leads back to the Connect page. The server is a set of mocks.
 */
import { describe, expect, it, vi } from 'vitest';

import {
  KEY,
  mountPage,
  reply,
  serverError,
  setUpMcpPageTests,
  URL,
} from '@/test/mcpPageHarness';
import { waitFor } from '@/test/waitFor';

import { McpGuidePage } from './McpGuidePage';

const server = vi.hoisted(() => ({
  mcpKey: vi.fn(),
  mcpKeyCreate: vi.fn(),
  publicContent: vi.fn(),
}));
vi.mock('@/lib/server', () => ({ server, client: server }));

setUpMcpPageTests();

/** The guide as the server renders it, with the placeholders the page fills. */
const GUIDE = {
  type: 'markdown',
  fileName: 'mcp-for-users.md',
  content: '',
  isInsider: false,
  breadcrumbs: [],
  headings: [
    { level: 1, text: 'Using Jeeves', slug: 'using-jeeves' },
    { level: 2, text: 'What your key can do', slug: 'what-your-key-can-do' },
    { level: 2, text: 'Keep your key safe', slug: 'keep-your-key-safe' },
  ],
  html:
    '<h1 id="using-jeeves">Using Jeeves</h1>' +
    '<p data-testid="intro">Endpoint <code>YOUR_MCP_URL</code>, key YOUR_MCP_KEY, uploads to YOUR_SERVER_URL/api/upload/x</p>' +
    '<h2 id="what-your-key-can-do">What your key can do</h2><p>It acts as you.</p>' +
    '<h2 id="keep-your-key-safe">Keep your key safe</h2><p>The key is you.</p>',
};

/** The guide's first paragraph, once the page shows it. */
async function intro(): Promise<HTMLElement> {
  await waitFor(() => {
    expect(document.body.querySelector('[data-testid="intro"]')).not.toBeNull();
  });
  return document.body.querySelector('[data-testid="intro"]')!;
}

describe('the Connect user guide page', () => {
  it('fills in the server URL and the masked key, creating no key', async () => {
    server.publicContent.mockResolvedValue(GUIDE);
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage(McpGuidePage);
    expect((await intro()).textContent).toBe(
      `Endpoint ${URL}, key a1b2${'•'.repeat(60)}, uploads to https://jeeves.test/api/upload/x`,
    );
    expect(document.body.textContent).not.toContain(KEY);
    expect(server.publicContent).toHaveBeenCalledWith({
      slug: 'mcp-for-users',
    });
    expect(server.mcpKeyCreate).not.toHaveBeenCalled();
  });

  it.each([
    ['has no key yet', () => Promise.resolve(reply(null, null))],
    [
      'has no browser session',
      () =>
        Promise.reject(
          serverError(403, 'SERVER_FORBIDDEN', 'Browser session required'),
        ),
    ],
  ])('keeps the placeholders for a caller who %s', async (_name, mcpKey) => {
    server.publicContent.mockResolvedValue(GUIDE);
    server.mcpKey.mockImplementation(mcpKey);
    await mountPage(McpGuidePage);
    expect((await intro()).textContent).toBe(
      'Endpoint https://<this server>/mcp, key YOUR_MCP_KEY, uploads to https://<this server>/api/upload/x',
    );
    expect(document.body.querySelector('[role="alert"]')).toBeNull();
    expect(server.mcpKeyCreate).not.toHaveBeenCalled();
  });

  it('is laid out as a document: contents sidebar, body text in the theme colour', async () => {
    server.publicContent.mockResolvedValue(GUIDE);
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage(McpGuidePage);
    const paragraph = await intro();
    const contents = [
      ...document.body.querySelectorAll(
        '.toc-sidebar nav button, .toc-sidebar nav a',
      ),
    ].map((el) => el.textContent.trim());
    expect(contents).toEqual(
      expect.arrayContaining(['What your key can do', 'Keep your key safe']),
    );
    const frame = document.body.querySelector('.text-foreground')!;
    expect(getComputedStyle(paragraph).color).toBe(
      getComputedStyle(frame).color,
    );
  });

  it('leads back to the Connect page from its breadcrumbs', async () => {
    server.publicContent.mockResolvedValue(GUIDE);
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage(McpGuidePage);
    await intro();
    const crumbs = [...document.body.querySelectorAll('header nav a')].map(
      (a) => [a.textContent, a.getAttribute('href')],
    );
    expect(crumbs).toEqual([['Connect', '/connect']]);
    expect(document.title).toMatch(/^Connect user guide - /);
  });

  it('says why the guide failed to load', async () => {
    server.publicContent.mockRejectedValue(
      serverError(404, 'SERVER_NOT_FOUND', 'Not found'),
    );
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage(McpGuidePage);
    await waitFor(() => {
      expect(
        document.body.querySelector('[role="alert"]')?.textContent,
      ).toContain('Not found');
    });
  });
});
