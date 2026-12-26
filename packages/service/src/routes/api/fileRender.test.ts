/**
 * Tests for the file content rendering helper: the Markdown pipeline
 * (diagram hashes, embedded diagrams, outsider link rewriting, and the
 * sanitizer last of all, Decision 54).
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/index.js', () => ({
  getConfig: () => ({ roots: {} }),
}));

const getRoots = vi.hoisted(() => vi.fn(() => [{ id: 'r', fsPath: '/r/' }]));
vi.mock('../../util/platform.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getRoots,
}));

const HASH = 'a'.repeat(64);
const parseOptions = vi.hoisted(() => vi.fn());
vi.mock('../../services/markdown.js', () => ({
  parseMarkdown: (src: string, options: unknown) => {
    parseOptions(options);
    return {
      html:
        src === 'plain'
          ? '<p>plain</p>'
          : `<p>${src}</p><div data-diagram-hash="${'a'.repeat(64)}"></div>`,
      headings: [{ level: 1, text: 'H', slug: 'h' }],
    };
  },
}));

const registerDiagramHashes = vi.fn();
vi.mock('../../services/exportCache.js', () => ({
  registerDiagramHashes: (...a: unknown[]): unknown =>
    registerDiagramHashes(...a),
}));

const renderEmbeddedDiagrams = vi.fn();
vi.mock('../../services/embeddedDiagrams.js', () => ({
  renderEmbeddedDiagrams: (...a: unknown[]): unknown =>
    renderEmbeddedDiagrams(...a),
}));

const rewriteLinksForDeepShare = vi.fn();
vi.mock('../../services/deepShareLinks.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  rewriteLinksForDeepShare: (...a: unknown[]): unknown =>
    rewriteLinksForDeepShare(...a),
}));

const rewriteLinksForPathShare = vi.fn();
vi.mock('../../services/pathShareLinks.js', () => ({
  rewriteLinksForPathShare: (...a: unknown[]): unknown =>
    rewriteLinksForPathShare(...a),
}));

const { renderMarkdownContent } = await import('./fileRender.js');
const { isDirectoryUrlPath } = await import('../../services/contentPath.js');

describe('renderMarkdownContent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    renderEmbeddedDiagrams.mockResolvedValue('<p>rendered</p>');
    rewriteLinksForDeepShare.mockReturnValue('<p>deep</p>');
    rewriteLinksForPathShare.mockReturnValue('<p>simple</p>');
  });

  const request = (r: Partial<FastifyRequest> & { query?: object }) =>
    ({ headers: {}, query: {}, ...r }) as FastifyRequest;

  it('renders for insiders without link rewriting and registers diagram hashes', async () => {
    const out = await renderMarkdownContent(
      'hi',
      request({ authSeed: 'seed' }),
      '/fs/j/doc/a.md',
      'j/doc/a.md',
      true,
    );
    expect(out.html).toContain('<p>hi</p>');
    expect(out.headings).toHaveLength(1);
    expect(registerDiagramHashes).toHaveBeenCalledWith('/fs/j/doc/a.md', [
      HASH,
    ]);
    expect(rewriteLinksForPathShare).not.toHaveBeenCalled();
    expect(rewriteLinksForDeepShare).not.toHaveBeenCalled();
  });

  it('skips hash registration when there are no diagrams', async () => {
    await renderMarkdownContent('plain', request({}), '/fs/a.md', 'a.md', true);
    expect(registerDiagramHashes).not.toHaveBeenCalled();
  });

  it('passes a numeric deep-share depth through', async () => {
    await renderMarkdownContent(
      'hi',
      request({
        authSeed: 'seed',
        deepShareParams: { d: '3', dirs: '0', s: 'stk' },
      }),
      '/fs/a.md',
      'j/a.md',
      false,
    );
    const call = rewriteLinksForDeepShare.mock.calls[0] as unknown[];
    expect(call.slice(3, 5)).toEqual([3, false]);
  });

  it('renders embedded diagrams on request', async () => {
    const out = await renderMarkdownContent(
      'hi',
      request({ query: { render_diagrams: '1' } }),
      '/fs/a.md',
      'a.md',
      true,
    );
    expect(out.html).toBe('<p>rendered</p>');
  });

  it('rewrites links and images for a plain share with its own credential (#299)', async () => {
    const out = await renderMarkdownContent(
      'hi',
      request({
        authSeed: 'seed',
        authMatchedPath: '/j',
        credentialQuery: { key: 'K', exp: '9' },
      }),
      '/fs/a.md',
      'j/a.md',
      false,
    );
    expect(out.html).toBe('<p>simple</p>');
    expect(rewriteLinksForPathShare).toHaveBeenCalledWith(expect.any(String), {
      seed: 'seed',
      currentPath: '/j/a.md',
      sharedPath: '/j',
      credential: 'k=K&exp=9',
    });
  });

  it('sanitizes the result after diagrams and link rewriting (Decision 54)', async () => {
    renderEmbeddedDiagrams.mockResolvedValue(
      '<div data-type="mermaid"><svg onload="alert(1)"><script>alert(2)</script><path d="M0 0"></path></svg></div>',
    );
    rewriteLinksForPathShare.mockImplementation(
      (html: string) => `${html}<a href="javascript:alert(3)" data-x="1">l</a>`,
    );
    const out = await renderMarkdownContent(
      'hi',
      request({ authSeed: 'seed', query: { render_diagrams: '1' } }),
      '/fs/a.md',
      'j/a.md',
      false,
    );
    expect(out.html).toBe(
      '<div data-type="mermaid"><svg><path d="M0 0"></path></svg></div><a>l</a>',
    );
  });

  it('rewrites only images for an outsider without a URL key', async () => {
    await renderMarkdownContent(
      'hi',
      request({ authSeed: 'seed' }),
      '/fs/a.md',
      'j/a.md',
      false,
    );
    expect(rewriteLinksForPathShare).toHaveBeenCalledWith(expect.any(String), {
      seed: 'seed',
      currentPath: '/j/a.md',
      sharedPath: '/j/a.md',
      credential: undefined,
    });
  });

  it('rewrites links for deep outsider shares', async () => {
    const out = await renderMarkdownContent(
      'hi',
      request({
        authSeed: 'seed',
        deepShareParams: { d: 'x', dirs: '1', s: 'stk' },
        query: { exp: '9' },
      }),
      '/fs/a.md',
      'j/a.md',
      false,
    );
    expect(out.html).toBe('<p>deep</p>');
    // Non-numeric depth falls back to 0.
    expect(rewriteLinksForDeepShare).toHaveBeenCalledWith(
      expect.any(String),
      'seed',
      '/j/a.md',
      0,
      true,
      'stk',
      '9',
      isDirectoryUrlPath,
    );
  });

  it.each([
    ['linux', [{ id: 'r', fsPath: '/r/' }], 1],
    ['win32', [], 0],
  ])(
    'links paths under the roots on %s, scanning no drives on Windows',
    async (platform, roots, scans) => {
      const real = process.platform;
      Object.defineProperty(process, 'platform', { value: platform });
      try {
        await renderMarkdownContent(
          'hi',
          request({}),
          '/fs/a.md',
          'a.md',
          true,
        );
      } finally {
        Object.defineProperty(process, 'platform', { value: real });
      }
      expect(parseOptions).toHaveBeenCalledWith(
        expect.objectContaining({ linkPathRoots: roots }),
      );
      expect(getRoots).toHaveBeenCalledTimes(scans);
    },
  );
});
