/**
 * File content API route: returns a file's content and, where supported,
 * its rendered form (Markdown, Mermaid, PlantUML, SVG, CSV, watcher-rendered
 * text), every rendered form sanitized (Decisions 54, 62); or, with
 * `startLine`, `lineCount` or `find`, part of its source
 * (`fileContentPartial.ts`, Decision 101).
 *
 * Handler: `fileContent` (GET /api/file/*; writes: fileWrite.ts, mutations: fileMutations.ts)
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { NotAFile, NotFound } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { getConfig } from '../../config/index.js';
import { csvToHtmlTable } from '../../services/csv.js';
import { diagramKey, getOrRenderDiagram } from '../../services/diagramCache.js';
import { parseFrontMatter } from '../../services/frontMatter.js';
import {
  documentTitle,
  isNativeMarkdown,
  loadMarkdownDocument,
} from '../../services/markdownDocument.js';
import { renderMermaidSvg } from '../../services/mermaid.js';
import { renderPlantUmlSvg } from '../../services/plantuml.js';
import { sanitizeHtml, sanitizeSvg } from '../../services/sanitize.js';
import { filterBreadcrumbsForOutsider } from '../../util/breadcrumbs.js';
import { looksLikeText, PLANTUML_EXTS } from '../../util/fileDetection.js';
import { readText, sha256Of } from '../../util/fileSha256.js';
import { breadcrumbParts, getRoots } from '../../util/platform.js';
import { isPartialRead, partialRead } from './fileContentPartial.js';
import { readableLinks, requireReturnable } from './fileContentReading.js';
import { renderMarkdownContent } from './fileRender.js';
import { renderPolicyOf } from './requestRenderPolicy.js';
import { fsPathOf, NOT_FOUND_MESSAGE, requirePath } from './routePath.js';

/** Image extensions recognized for type detection. */
const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico'];

/** `fileContent`: a file's content and, where supported, its rendering. */
export const fileContentHandlers: HandlersFor<'fileContent'> = {
  fileContent: async ({ params, query }, request) => {
    const rawOnly = query.raw === '1';
    const reqPath = requirePath(params['*']);
    const roots = getRoots(getConfig().roots);
    const resolved = fsPathOf(reqPath, roots);
    if (!fs.existsSync(resolved)) throw new NotFound(NOT_FOUND_MESSAGE);

    const stats = fs.statSync(resolved);
    if (stats.isDirectory())
      throw new NotAFile('Use /api/path/ for directories');
    // Part of the file (lines, or a search) has limits of its own.
    const partial = isPartialRead(query);
    if (!partial) requireReturnable(resolved, stats.size, query);

    const ext = path.extname(resolved).toLowerCase();
    const isInsider = request.accessMode === 'insider';
    const fileName = path.basename(resolved);
    // Fields common to every response shape; Markdown documents replace
    // `title` with the document's own (#262).
    const base = {
      fileName,
      title: fileName,
      breadcrumbs: filterBreadcrumbsForOutsider(
        breadcrumbParts(resolved, roots),
        isInsider,
        request.authMatchedPath ?? null,
        false,
      ),
      isInsider,
    };
    if (partial)
      return ok({ ...partialRead(resolved, stats.size, query), ...base });

    // Native Markdown, raw: no rendering (rendered below with the loader).
    const native = isNativeMarkdown(resolved);
    // Where the links of the Markdown the web view shows lead, when asked
    // (Decision 75; `content` is never changed).
    const linksOf = (markdown: string) =>
      query.links === '1'
        ? { links: readableLinks(markdown, reqPath, roots, request) }
        : {};
    if (native && rawOnly) {
      const { content, sha256 } = readText(resolved);
      const { data } = parseFrontMatter(content).frontMatter;
      return ok({
        type: 'markdown' as const,
        content,
        sha256,
        ...base,
        title: documentTitle(data, fileName),
        ...linksOf(content),
      });
    }

    // Diagrams
    const diagramType: 'mermaid' | 'plantuml' | null =
      ext === '.mmd'
        ? 'mermaid'
        : PLANTUML_EXTS.includes(ext)
          ? 'plantuml'
          : null;
    if (diagramType) {
      const { content, sha256 } = readText(resolved);
      if (rawOnly) return ok({ type: diagramType, content, sha256, ...base });
      const policy = renderPolicyOf(request);
      const key = diagramKey(
        diagramType,
        content,
        path.dirname(resolved),
        policy,
      );
      const svg = await getOrRenderDiagram(key, () =>
        diagramType === 'mermaid'
          ? renderMermaidSvg(resolved)
          : renderPlantUmlSvg(resolved, policy),
      );
      const html = svg === null ? null : sanitizeSvg(svg);
      return ok({ type: diagramType, content, sha256, html, ...base });
    }

    // SVG: the viewer shows `html`, the file through the sanitizer (D62).
    if (ext === '.svg') {
      const { content, sha256 } = readText(resolved);
      if (rawOnly)
        return ok({ type: 'svg' as const, content, sha256, ...base });
      const html = sanitizeSvg(content);
      return ok({ type: 'svg' as const, content, sha256, html, ...base });
    }

    // CSV
    if (ext === '.csv') {
      const { content, sha256 } = readText(resolved);
      if (rawOnly)
        return ok({ type: 'text' as const, content, sha256, ...base });
      const html = sanitizeHtml(csvToHtmlTable(content));
      return ok({ type: 'csv' as const, content, sha256, html, ...base });
    }

    // Markdown documents (native, or text rendered by jeeves-watcher)
    const buffer = fs.readFileSync(resolved);
    if (native || looksLikeText(buffer)) {
      const content = buffer.toString('utf8');
      const sha256 = sha256Of(buffer);
      const doc = rawOnly ? null : await loadMarkdownDocument(resolved);
      if (doc) {
        const rendered = await renderMarkdownContent(
          doc.source,
          request,
          resolved,
          reqPath,
          isInsider,
        );
        return ok({
          type: 'markdown' as const,
          content,
          sha256,
          ...rendered,
          ...base,
          title: doc.title,
          mtime: stats.mtimeMs,
          // Watcher documents only (undefined fields are not sent).
          renderAs: doc.renderAs,
          matchedRules: doc.matchedRules,
          ...linksOf(doc.source),
        });
      }
      return ok({ type: 'text' as const, content, sha256, ...base });
    }

    // Images
    if (IMAGE_EXTS.includes(ext)) {
      return ok({ type: 'image' as const, ...base });
    }

    // Binary
    return ok({ type: 'binary' as const, size: stats.size, ...base });
  },
};
