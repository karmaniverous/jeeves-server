// @vitest-environment node
/**
 * `GET /api/public-content/:slug`: a public page's Markdown, rendered and
 * sanitized like every other view (Decision 54); `content` is the source.
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';
import { describe, expect, it, vi } from 'vitest';

import type * as Markdown from '../../services/markdown.js';

const PAGE =
  '# Terms\n\n<img src="x" onerror="alert(1)"><script>alert(2)</script>\n';

/** The files read, by path. */
const reads = vi.hoisted(() => [] as string[]);
vi.mock('node:fs/promises', () => ({
  default: {
    readFile: (file: string) => {
      reads.push(file.replaceAll('\\', '/'));
      return file.endsWith('terms.md') ||
        file.endsWith('user-guide.md') ||
        file.endsWith('mcp-for-users.md')
        ? Promise.resolve(PAGE)
        : Promise.reject(new Error('ENOENT'));
    },
  },
}));

/** The render policy each parseMarkdown call was given. */
const policies = vi.hoisted(() => [] as unknown[]);
vi.mock('../../services/markdown.js', async (importOriginal) => {
  const real = await importOriginal<typeof Markdown>();
  return {
    ...real,
    parseMarkdown: (
      ...args: Parameters<typeof real.parseMarkdown>
    ): ReturnType<typeof real.parseMarkdown> => {
      policies.push(args[1]?.renderPolicy);
      return real.parseMarkdown(...args);
    },
  };
});

const { publicContentHandlers } = await import('./publicContent.js');

const get = (slug: string, request: Partial<FastifyRequest> = {}) =>
  publicContentHandlers.publicContent(
    { params: { slug } } as never,
    request as FastifyRequest,
  );

describe('publicContent', () => {
  it('sends the page sanitized, and its source as written', async () => {
    const { body } = (await get('terms')) as {
      body: { html: string; content: string; headings: unknown[] };
    };
    expect(body.content).toBe(PAGE);
    expect(body.html).toContain('<img src="x">');
    expect(body.html).not.toMatch(/onerror|<script/);
    expect(body.headings).toEqual([{ level: 1, text: 'Terms', slug: 'terms' }]);
  });

  it("registers the page's diagrams under the caller's render policy", async () => {
    policies.length = 0;
    await get('terms');
    await get('terms', {
      access: {
        entry: 'publicContent',
        class: 'public',
        identity: { kind: 'mcpKey', name: 'n', seed: 's', scopes: [] },
      },
    });
    expect(policies).toEqual(['unrestricted', 'restricted']);
  });

  it('serves readme from the user guide', async () => {
    await expect(get('readme')).resolves.toMatchObject({
      body: { fileName: 'readme.md', content: PAGE },
    });
  });

  it("serves the Connect page's guide from guides/ (next-mcp.md, MCP page)", async () => {
    reads.length = 0;
    await expect(get('mcp-for-users')).resolves.toMatchObject({
      body: { fileName: 'mcp-for-users.md', content: PAGE },
    });
    expect(reads).toEqual([
      expect.stringMatching(/\/guides\/mcp-for-users\.md$/),
    ]);
  });

  it('reads any other slug from content/, an inherited property name too', async () => {
    reads.length = 0;
    await expect(get('toString')).rejects.toMatchObject({
      code: 'SERVER_NOT_FOUND',
    });
    expect(reads).toEqual([expect.stringMatching(/\/content\/toString\.md$/)]);
  });

  it('refuses a bad slug and does not find a missing page', async () => {
    await expect(get('../x')).rejects.toMatchObject({
      code: 'SERVER_INVALID_REQUEST',
    });
    await expect(get('missing')).rejects.toMatchObject({
      code: 'SERVER_NOT_FOUND',
    });
  });
});
