/**
 * The Connect page's layout in real Chromium (#356, #357): the document pages' layout (one reading card, scrolling at the window's edge); a contents sidebar listing the sections shown (those that need the key only with it; a refusal for want of a session said once) whose height limit matches the header as measured (#357 review: the page sets it from a constant, so this fails if the header's height ever moves away from it). The server is a set of mocks.
 */
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import {
  byTestId,
  KEY,
  keyShown,
  mountPage,
  pageAlert,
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

describe('laid out as the document pages are (#356)', () => {
  /** The page's scrolling area. */
  const main = () => document.body.querySelector('main')!;

  it('lists its title and sections in a contents sidebar that scrolls to them', async () => {
    await page.viewport(1280, 600);
    server.mcpKey.mockResolvedValue(reply(KEY));
    await mountPage();
    await keyShown();
    const entries = [
      ...document.body.querySelectorAll<HTMLElement>('.toc-sidebar nav button'),
    ].filter((b) => b.textContent.trim() !== '');
    expect(entries.map((b) => b.textContent.trim())).toEqual([
      'Connect',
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
      tools!.getBoundingClientRect().top - main().getBoundingClientRect().top;
    expect(offset()).toBeGreaterThan(100);
    await userEvent.click(entries.at(-1)!);
    await waitFor(() => {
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
    // The key's refusal alone decides it: the dashboard keeps its default reply.
    server.mcpKey.mockRejectedValue(refused);
    await mountPage();
    await waitFor(() => {
      expect(pageAlert()).not.toBeNull();
      expect(contents()).toEqual(['Connect']);
    });
    expect(
      document.body.textContent.match(/Browser session required/g),
    ).toHaveLength(1);
    expect(document.getElementById('claude')).toBeNull();
  });

  it('keeps the sections that load on their own when both loads fail for another reason', async () => {
    server.mcpKey.mockRejectedValue(new Error('key store offline'));
    server.claudeDashboard.mockRejectedValue(new Error('dashboard offline'));
    await mountPage();
    await waitFor(() => {
      expect(byTestId('claude-load-error')?.textContent).toBe(
        'dashboard offline',
      );
      expect(contents()).toEqual([
        'Connect',
        'Claude',
        'Your transcripts',
        'The instance',
      ]);
    });
    expect(byTestId('instance-status')).not.toBeNull();
  });

  it('lists the sections that load on their own when the key cannot load', async () => {
    server.mcpKey.mockRejectedValue(new Error('key store offline'));
    await mountPage();
    await waitFor(() => {
      expect(pageAlert()).not.toBeNull();
      expect(contents()).toEqual([
        'Connect',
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
    const card = document.body.querySelector('article.prose')!;
    expect(card.querySelector('h1')?.textContent).toBe('Connect');
    expect(document.body.querySelector('header nav')?.textContent).toContain(
      'Connect',
    );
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
      parseFloat(getComputedStyle(card.querySelector(selector)!).fontSize);
    expect(size('h1')).toBeGreaterThan(size('h2'));
    expect(size('h2')).toBeGreaterThan(size('section p'));
    expect(getComputedStyle(card.querySelector('section p')!).color).toBe(
      getComputedStyle(document.body.querySelector('.text-foreground')!).color,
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
