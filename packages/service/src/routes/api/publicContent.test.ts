// @vitest-environment node
/**
 * `GET /api/public-content/:slug`: a public page's Markdown, rendered and
 * sanitized like every other view (Decision 54); `content` is the source.
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';
import { describe, expect, it, vi } from 'vitest';

const PAGE =
  '# Terms\n\n<img src="x" onerror="alert(1)"><script>alert(2)</script>\n';

vi.mock('node:fs/promises', () => ({
  default: {
    readFile: (file: string) =>
      file.endsWith('terms.md') || file.endsWith('user-guide.md')
        ? Promise.resolve(PAGE)
        : Promise.reject(new Error('ENOENT')),
  },
}));

const { publicContentHandlers } = await import('./publicContent.js');

const get = (slug: string) =>
  publicContentHandlers.publicContent(
    { params: { slug } } as never,
    {} as FastifyRequest,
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

  it('serves readme from the user guide', async () => {
    await expect(get('readme')).resolves.toMatchObject({
      body: { fileName: 'readme.md', content: PAGE },
    });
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
