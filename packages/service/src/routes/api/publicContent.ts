/**
 * Public content API route — serves rendered, sanitized markdown for
 * public pages (Decision 54).
 *
 * Handler: `publicContent` (GET /api/public-content/:slug), no authentication.
 *
 * @packageDocumentation
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { packageDirectorySync } from 'package-directory';

import { InvalidRequest, NotFound } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { parseMarkdown } from '../../services/markdown.js';
import { sanitizeHtml } from '../../services/sanitize.js';
import { renderPolicyOf } from './requestRenderPolicy.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = packageDirectorySync({ cwd: __dirname }) ?? __dirname;

/**
 * Slugs served from a guide (`guides/`) rather than `content/`: the README
 * and the Connect page's guide for users (next-mcp.md, MCP page).
 */
const GUIDE_SLUGS: Readonly<Record<string, string>> = {
  readme: 'user-guide.md',
  'mcp-for-users': 'mcp-for-users.md',
};

/** Allowed slug pattern — alphanumeric, hyphens, underscores only. */
const SLUG_RE = /^[\w-]+$/;

/** `publicContent`: a public page's rendered Markdown (no auth). */
export const publicContentHandlers: HandlersFor<'publicContent'> = {
  publicContent: async ({ params }, request) => {
    const { slug } = params;

    if (!SLUG_RE.test(slug)) throw new InvalidRequest('Invalid slug');

    // A guide slug → guides/<file>; everything else → content/{slug}.md
    const guide = Object.hasOwn(GUIDE_SLUGS, slug) ? GUIDE_SLUGS[slug] : null;
    const filePath = guide
      ? path.join(serverRoot, 'guides', guide)
      : path.join(serverRoot, 'content', `${slug}.md`);

    let markdown: string;
    try {
      markdown = await fs.readFile(filePath, 'utf8');
    } catch {
      throw new NotFound('Not found');
    }

    const rendered = parseMarkdown(markdown, {
      contextDir: path.dirname(filePath),
      renderPolicy: renderPolicyOf(request),
    });
    const { headings } = rendered;
    const html = sanitizeHtml(rendered.html);

    // Return FileContent-shaped response so the SPA can reuse
    // FileContentView / MarkdownView directly.
    return ok({
      type: 'markdown' as const,
      content: markdown,
      html,
      headings,
      fileName: `${slug}.md`,
      breadcrumbs: [],
      isInsider: false as const,
    });
  },
};
