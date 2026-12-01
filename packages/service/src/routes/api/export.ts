/**
 * Document and directory export routes.
 *
 * Handles: /api/export/* (PDF/DOCX/ZIP), /api/export-cache/* (cache clearing).
 * Diagram export routes (Mermaid/PlantUML) are in diagramExport.ts.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import { getBindAddress } from '@karmaniverous/jeeves';

import {
  ExportFailed,
  ExportUnsupported,
  InternalKeyMissing,
  NotFound,
} from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { getConfig } from '../../config/index.js';
import { appendEvent } from '../../services/eventQueue.js';
import { exportPage } from '../../services/export.js';
import {
  cacheExport,
  clearDiagramCacheForFile,
  clearExportCache,
  clearStandaloneDiagramCache,
  getCachedExport,
} from '../../services/exportCache.js';
import {
  DEFAULT_PRINT_STYLE,
  documentExportKey,
} from '../../services/exportCacheKey.js';
import { loadMarkdownDocument } from '../../services/markdownDocument.js';
import { resolvePrintStyle } from '../../services/printStyles.js';
import {
  RENDER_TIMEOUT_MS,
  RenderFailedError,
} from '../../services/puppeteer.js';
import {
  issueRenderPolicyToken,
  revokeRenderPolicyToken,
} from '../../services/renderPolicyTokens.js';
import { attachmentDisposition } from '../../util/contentDisposition.js';
import { getRoots } from '../../util/platform.js';
import { pathKeyQuery } from '../../util/shareQuery.js';
import { directoryArchive, isArchiveFormat } from './archiveExport.js';
import { RENDER_POLICY_PARAM, renderPolicyOf } from './requestRenderPolicy.js';
import { fsPathOf, NOT_FOUND_MESSAGE, requirePath } from './routePath.js';
import { requireInsider } from './scopeGuard.js';

/**
 * How long an export's render-policy token lives: Puppeteer's four render
 * stages (load, page, render state, code blocks), each within
 * {@link RENDER_TIMEOUT_MS}. The handler ends it sooner, when the export
 * is done.
 */
export const RENDER_POLICY_TOKEN_TTL_MS = 4 * RENDER_TIMEOUT_MS;

/**
 * Build the loopback URL Puppeteer renders for a document export. The key
 * travels as `k` (#279); the requester's render-policy token as
 * `renderPolicy`, which the page passes on to `fileContent`.
 */
export function buildRenderUrl(
  host: string,
  port: number,
  reqPath: string,
  key: string,
  policyToken: string,
): string {
  return `http://${host}:${String(port)}/browse/${reqPath}?${pathKeyQuery(key)}&render_diagrams=1&plain_code=1&${RENDER_POLICY_PARAM}=${policyToken}`;
}

/**
 * Render a PDF or DOCX export, logging a failure to the event log. A render
 * that did not complete (sign-in page, SPA error, timeout) is
 * `SERVER_EXPORT_FAILED`; `SERVER_CHROME_UNAVAILABLE` from the browser
 * launch passes through; anything else is a masked 500.
 *
 * @param format - The export format.
 * @param render - Renders the document.
 * @returns The rendered bytes.
 */
export async function renderExport(
  format: 'pdf' | 'docx',
  render: () => Promise<Buffer>,
): Promise<Buffer> {
  try {
    return await render();
  } catch (err) {
    appendEvent({ kind: `${format}_export_error`, error: String(err) });
    // Sign-in, error or timed-out render: nothing was cached.
    if (err instanceof RenderFailedError)
      throw new ExportFailed(
        `${format.toUpperCase()} export failed: document did not render`,
      );
    throw err;
  }
}

/** The export handlers: `export` (PDF/DOCX/ZIP/tar), `exportCacheClear`. */
export const exportHandlers: HandlersFor<'export' | 'exportCacheClear'> = {
  export: async ({ params, query }, request) => {
    const reqPath = requirePath(params['*']);
    const resolved = fsPathOf(reqPath, getRoots(getConfig().roots));
    if (!fs.existsSync(resolved)) throw new NotFound(NOT_FOUND_MESSAGE);

    const format = query.format ?? 'pdf';
    const stats = fs.statSync(resolved);

    // ZIP/tar export for directories
    if (stats.isDirectory()) {
      if (!isArchiveFormat(format))
        throw new ExportUnsupported(
          'Directories only support zip or tar export',
        );
      return directoryArchive(request, resolved, reqPath, format);
    }

    // PDF/DOCX export for files
    if (format !== 'pdf' && format !== 'docx')
      throw new ExportUnsupported('Files support pdf or docx export');

    // A Markdown document: native, or rendered as Markdown by the watcher
    // (unreachable watcher: SERVER_WATCHER_UNAVAILABLE, nothing cached).
    const doc = await loadMarkdownDocument(resolved, { requireWatcher: true });
    if (!doc)
      throw new ExportUnsupported(
        'Only markdown files support PDF/DOCX export',
      );

    // The access hook has already authorised the caller for this path, so
    // render with the server's _internal key whatever link the caller
    // used (expiring and deep keys don't verify on the render URL; #295).
    const config = getConfig();
    const { port } = config;
    const exportKey = config.internalInsiderKey;
    if (!exportKey) throw new InternalKeyMissing();

    const bindAddr = getBindAddress('server');
    // Use loopback if bound to all interfaces (0.0.0.0 is not a valid request target)
    const renderHost = bindAddr === '0.0.0.0' ? '127.0.0.1' : bindAddr;
    const fileName = path.basename(resolved);
    const baseName = path.parse(fileName).name;

    const contentType =
      format === 'pdf'
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const fileExt = format === 'pdf' ? 'pdf' : 'docx';

    // Print styles are PDF-only (Decision 18): DOCX ignores `jeeves.print`.
    const style =
      format === 'pdf'
        ? resolvePrintStyle(doc.directives, resolved)
        : undefined;

    // The page renders with `_internal`; its PlantUML renders under the
    // requester's policy, carried by a token (next-content-safety.md).
    const policy = renderPolicyOf(request);

    // Served from the export cache when there; rendered and cached if not.
    const key = documentExportKey(resolved, doc, format, {
      roots: getRoots(config.roots),
      style,
      policy,
    });
    const cached = getCachedExport(key, format);
    const buffer =
      cached?.buffer ??
      (await renderExport(format, async () => {
        const token = issueRenderPolicyToken(
          policy,
          RENDER_POLICY_TOKEN_TTL_MS,
        );
        try {
          return await exportPage({
            url: buildRenderUrl(renderHost, port, reqPath, exportKey, token),
            fileName,
            format: format,
            authKey: exportKey,
            printStyle: style,
          });
        } finally {
          revokeRenderPolicyToken(token);
        }
      }));
    const printStyle = cached?.printStyle ?? style?.name;
    if (!cached)
      cacheExport({
        fsPath: resolved,
        key,
        format,
        buffer,
        printStyle: style?.name ?? DEFAULT_PRINT_STYLE.name,
      });

    return ok(buffer, {
      'content-type': contentType,
      'content-disposition': attachmentDisposition(`${baseName}.${fileExt}`),
      'content-length': String(buffer.length),
      ...(printStyle !== undefined && { 'x-print-style': printStyle }),
    });
  },
  exportCacheClear: async ({ params }, request) => {
    // Insider only: clearing caches is not something a share link grants.
    requireInsider(request);
    const resolved = fsPathOf(
      requirePath(params['*']),
      getRoots(getConfig().roots),
    );

    const { getDiagramCacheDir } =
      await import('../../services/diagramCache.js');
    const diagCacheDir = getDiagramCacheDir();
    const exportCount = clearExportCache(resolved);
    const embeddedCount = clearDiagramCacheForFile(resolved, diagCacheDir);
    const standaloneCount = clearStandaloneDiagramCache(resolved, diagCacheDir);

    return ok({
      cleared: {
        exports: exportCount,
        diagrams: embeddedCount + standaloneCount,
      },
    });
  },
};
