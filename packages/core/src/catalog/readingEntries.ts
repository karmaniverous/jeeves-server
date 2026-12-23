/**
 * The reading entries beside `fileContent` (Decisions 42, 47, 50, 72): `fileImage` (an image's bytes with its real type), `downloadLink` (an expiring single-file share link for any other file) and `guide` (the server's guide for agents, as Markdown; the service supplies its text). Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { downloadLinkResponseSchema } from './readingSchemas.js';
import {
  access,
  BROWSE_PATH,
  INSIDER_OR_BEARER,
  KEY_SESSION_OR_BEARER,
  route,
  SHARE_QUERY,
} from './route.js';

/** The reading entries. */
export const READING_ENTRIES = [
  {
    ...route('fileImage', 'GET', '/api/image/*'),
    ...BROWSE_PATH,
    ...SHARE_QUERY,
    /** The image's bytes, up to `mcp.maxImageBytes`. */
    response: z.instanceof(Uint8Array),
    // PNG, JPEG, GIF or WebP: an image result over MCP, typed per reply.
    /**
     * PNG, JPEG, GIF or WebP by the file, so the catalog can only say an image.
     * Over MCP it becomes an image result.
     */
    contentType: 'image/*',
    ...access(KEY_SESSION_OR_BEARER, 'read'),
  },
  {
    ...route('downloadLink', 'GET', '/api/download-link/*'),
    ...BROWSE_PATH,
    ...SHARE_QUERY,
    /**
     * The signed URL and when it expires. Anyone who holds the URL can use it.
     */
    response: downloadLinkResponseSchema,
    ...access(INSIDER_OR_BEARER, 'read'),
  },
  {
    ...route('guide', 'GET', '/api/guide'),
    /** The guide's Markdown source, not rendered. */
    response: z.string(),
    /** Text, so an MCP tool returns it as is and not as JSON. */
    contentType: 'text/markdown',
    ...access(INSIDER_OR_BEARER, 'read'),
  },
] as const;
