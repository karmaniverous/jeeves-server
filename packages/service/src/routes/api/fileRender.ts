/**
 * Markdown rendering for the file content API: parses Markdown to HTML,
 * registers diagram hashes, optionally renders embedded diagrams,
 * rewrites links for outsider shares and sanitizes the result (Decision 54).
 *
 * @packageDocumentation
 */

import path from 'node:path';

import { getUrlKey } from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';

import { rootFirst } from '../../auth/listedRoots.js';
import { getConfig } from '../../config/index.js';
import { isDirectoryUrlPath } from '../../services/contentPath.js';
import { rewriteLinksForDeepShare } from '../../services/deepShareLinks.js';
import { toDeepShareContext } from '../../services/deepShareStack.js';
import { renderEmbeddedDiagrams } from '../../services/embeddedDiagrams.js';
import { registerDiagramHashes } from '../../services/exportCache.js';
import { parseMarkdown } from '../../services/markdown.js';
import { rewriteLinksForPathShare } from '../../services/pathShareLinks.js';
import { sanitizeHtml } from '../../services/sanitize.js';
import { getRoots } from '../../util/platform.js';
import { pathKeyQuery } from '../../util/shareQuery.js';
import { renderPolicyOf } from './requestRenderPolicy.js';

/** Rendered Markdown: HTML plus heading outline. */
export interface RenderedMarkdown {
  html: string;
  headings: { level: number; text: string; slug: string }[];
}

/**
 * Shared markdown rendering pipeline: parse → diagram hashes → optional
 * diagram rendering → optional deep share link rewriting → sanitizer.
 */
export async function renderMarkdownContent(
  markdownSource: string,
  request: FastifyRequest,
  resolved: string,
  reqPath: string,
  isInsider: boolean,
): Promise<RenderedMarkdown> {
  const urlDir = reqPath.includes('/')
    ? reqPath.substring(0, reqPath.lastIndexOf('/'))
    : '';
  const { headings, html: parsedHtml } = parseMarkdown(markdownSource, {
    // Windows path links map drive letters themselves: no drive scan per
    // render (getRoots probes every letter there).
    linkPathRoots:
      process.platform === 'win32'
        ? []
        : rootFirst(getRoots(getConfig().roots), reqPath),
    basePath: urlDir,
    contextDir: path.dirname(resolved),
    renderPolicy: renderPolicyOf(request),
  });
  let html = parsedHtml;

  // Register diagram hashes for cache-clear reverse index
  const diagramHashMatches = [
    ...html.matchAll(/data-diagram-hash="([a-f0-9]{64})"/g),
  ];
  if (diagramHashMatches.length > 0) {
    registerDiagramHashes(
      resolved,
      diagramHashMatches.map((m) => m[1]),
    );
  }

  if ((request.query as { render_diagrams?: string }).render_diagrams === '1') {
    html = await renderEmbeddedDiagrams(html, renderPolicyOf(request));
  }

  const deepShare = request.deepShareParams;
  const seed = request.authSeed;
  if (!isInsider && seed) {
    if (deepShare) {
      const context = toDeepShareContext(
        deepShare,
        (request.query as { exp?: string }).exp,
      );
      html = rewriteLinksForDeepShare(
        html,
        seed,
        `/${reqPath}`,
        context.maxDepth,
        context.dirs,
        context.stackCompressed,
        context.exp,
        isDirectoryUrlPath,
      );
    } else {
      // A plain share's key covers its path and everything under it (#299):
      // links carry the credential the access hook verified.
      const query = request.credentialQuery ?? {};
      const key = getUrlKey(query);
      html = rewriteLinksForPathShare(html, {
        seed,
        currentPath: `/${reqPath}`,
        sharedPath: request.authMatchedPath ?? `/${reqPath}`,
        credential: key && pathKeyQuery(key, query.exp),
      });
    }
  }

  // Last: after diagrams and link rewriting, so all of it is sanitized (D54).
  return { html: sanitizeHtml(html), headings };
}
