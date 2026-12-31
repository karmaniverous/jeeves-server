/**
 * `fileContent`'s opt-in reading fields for MCP clients: `binary: 'refuse'` (415 for a file that isn't text, Decision 49), `maxBytes` (413 for a larger text file, Decision 63), both naming `downloadLink`, and `links` (where a Markdown document's links lead, limited to paths the caller may read, Decision 75); and the check a ranged read, `find` and `fileEdit` share: a text file within `files.textMaxMb` (Decision 111). Reads the file system.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';
import path from 'node:path';

import type { fileContentReadingQuerySchema } from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';

import { TooLarge, UnsupportedMedia } from '../../api/errors.js';
import { rootFirst } from '../../auth/listedRoots.js';
import { canAccessResolved } from '../../auth/resolvedScope.js';
import { getConfig } from '../../config/index.js';
import { linkTarget, writtenLinks } from '../../services/markdownLinks.js';
import { isTempSiblingPath } from '../../services/tempReach.js';
import {
  looksLikeText,
  MARKDOWN_EXTS,
  PLANTUML_EXTS,
  TEXT_SNIFF_BYTES,
} from '../../util/fileDetection.js';
import { readHead } from '../../util/fileHead.js';
import { imageTypeOf } from '../../util/imageType.js';
import {
  encodeUrlPath,
  type RootEntry,
  urlPathToFs,
} from '../../util/platform.js';
import { getLinkOrigin } from '../../util/publicOrigin.js';

/** Extensions `fileContent` returns as text whatever their bytes. */
const TEXT_EXTS: readonly string[] = [
  ...MARKDOWN_EXTS,
  '.mmd',
  ...PLANTUML_EXTS,
  '.svg',
  '.csv',
];

/** `fileContent`'s reading fields, parsed. */
type ReadingQuery = z.infer<typeof fileContentReadingQuerySchema>;

/**
 * Refuse a file `fileContent` was asked not to return: one that isn't text
 * under `binary: 'refuse'`, or a text file over `maxBytes`. Without either
 * field nothing is read and nothing is refused (Decisions 49, 63).
 *
 * @param resolved - The file.
 * @param size - Its size in bytes.
 * @param query - The request's query.
 * @throws `SERVER_UNSUPPORTED_MEDIA` (415) or `SERVER_TOO_LARGE` (413).
 */
export function requireReturnable(
  resolved: string,
  size: number,
  { binary, maxBytes }: Pick<ReadingQuery, 'binary' | 'maxBytes'>,
): void {
  if (binary !== 'refuse' && maxBytes === undefined) return;
  const name = path.basename(resolved);
  const head = notTextHead(resolved);
  if (head) {
    if (binary !== 'refuse') return;
    throw notText(name, head);
  }
  if (maxBytes !== undefined && size > maxBytes)
    throw new TooLarge(
      `${name} is ${String(size)} bytes, over maxBytes (${String(maxBytes)}): use downloadLink to get it`,
    );
}

/**
 * The first bytes of a file that isn't text, by its extension or its
 * content.
 *
 * @param resolved - The file.
 * @returns Its head, or null for a text file.
 */
function notTextHead(resolved: string): Buffer | null {
  if (TEXT_EXTS.includes(path.extname(resolved).toLowerCase())) return null;
  const head = readHead(resolved, TEXT_SNIFF_BYTES);
  return looksLikeText(head) ? null : head;
}

/** The 415 for a file that isn't text, naming the tool that returns it. */
const notText = (name: string, head: Buffer) =>
  new UnsupportedMedia(
    imageTypeOf(head)
      ? `${name} is an image, not text: use fileImage to see it or downloadLink to get it`
      : `${name} is not a text file: use downloadLink to get it`,
  );

/**
 * Require a text file small enough to read whole: what a ranged read,
 * `find` and `fileEdit` work on (Decisions 106, 111). They read and hash
 * all of it, so `files.textMaxMb` bounds it whatever part is asked for.
 *
 * @param resolved - The file.
 * @param size - Its size in bytes.
 * @throws `SERVER_UNSUPPORTED_MEDIA` (415) for a file that isn't text,
 *   `SERVER_TOO_LARGE` (413) over `files.textMaxMb`.
 */
export function requireWholeText(resolved: string, size: number): void {
  const name = path.basename(resolved);
  const head = notTextHead(resolved);
  if (head) throw notText(name, head);
  const { textMaxMb } = getConfig().files;
  if (size > textMaxMb * 1024 * 1024)
    throw new TooLarge(
      `${name} is ${String(size)} bytes, over the ${String(textMaxMb)} MiB limit for reading parts of a file or editing it (files.textMaxMb): use downloadLink to get it, and upload a replacement to change it`,
    );
}

/**
 * The links of a Markdown document that lead to a path the caller may read
 * (Decision 75): under a root, existing, inside the caller's scopes. A share
 * credential gets none, so the list reveals no path beyond what the share
 * opens.
 *
 * @param markdown - The document's source.
 * @param documentPath - Its browse path (no leading slash).
 * @param roots - The roots (as the route resolved them).
 * @param request - The request (its identity, scopes and origin).
 * @returns `{ href, path, url? }` per link, in document order.
 */
export function readableLinks(
  markdown: string,
  documentPath: string,
  roots: RootEntry[],
  request: FastifyRequest,
): { href: string; path: string; url?: string }[] {
  if (request.accessMode !== 'insider') return [];
  const origin = getLinkOrigin(getConfig(), request);
  const links = writtenLinks(markdown, {
    // As the web view renders path links (fileRender.ts).
    linkPathRoots:
      process.platform === 'win32' ? [] : rootFirst(roots, documentPath),
    platform: process.platform,
  });
  return links.flatMap(({ written, href }) => {
    const target = linkTarget(href, documentPath, origin);
    if (!target || !readable(target, roots, request)) return [];
    const url = origin ? `${origin}/browse${encodeUrlPath(target)}` : null;
    return [{ href: written, path: target, ...(url ? { url } : {}) }];
  });
}

/**
 * Whether a browse path names an existing file or folder under a root that
 * the caller's scopes grant.
 *
 * @param target - The browse path (leading slash).
 * @param roots - The roots.
 * @param request - The request.
 * @returns Whether it does.
 */
function readable(
  target: string,
  roots: RootEntry[],
  request: FastifyRequest,
): boolean {
  const fsPath = urlPathToFs(target, roots);
  return (
    fsPath !== null &&
    !isTempSiblingPath(target, roots) &&
    fs.existsSync(fsPath) &&
    canAccessResolved(target, request.scopes ?? [], () => roots)
  );
}
