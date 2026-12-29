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

describe('renderMarkdownContent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    renderEmbeddedDiagrams.mockResolvedValue('<p>rendered</p>');
    rewriteLinksForDeepShare.mockReturnValue('<p>deep</p>');
    rewriteLinksForPathShare.mockReturnValue('<p>simple</p>');
  });

  const request = (r: Partial<FastifyRequest> & { query?: object }) => {
    const fake: object = { headers: {}, query: {}, ...r };
    return fake as FastifyRequest;
  };

  it(
    'sanitizes the result after diagrams and link rewriting (Decision 54)',
    {
      meta: {
        harm: 'access',
        catches: 'A script in a document runs on our page when it is opened.',
      },
    },
    async () => {
      renderEmbeddedDiagrams.mockResolvedValue(
        '<div data-type="mermaid"><svg onload="alert(1)"><script>alert(2)</script><path d="M0 0"></path></svg></div>',
      );
      rewriteLinksForPathShare.mockImplementation(
        (html: string) =>
          `${html}<a href="javascript:alert(3)" data-x="1">l</a>`,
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
    },
  );
});
