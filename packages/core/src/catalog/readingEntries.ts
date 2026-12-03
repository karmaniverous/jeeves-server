/**
 * The reading entries beside `fileContent` (Decisions 42, 47, 50, 72): `fileImage` (an image's bytes with its real type), `downloadLink` (an expiring single-file share link for any other file) and `guide` (the server's guide for agents, as Markdown; the service supplies its text). Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { downloadLinkResponseSchema } from './readingSchemas.js';
import {
  browsePathParams,
  INSIDER_OR_BEARER,
  KEY_SESSION_OR_BEARER,
  route,
  shareQuerySchema,
} from './route.js';

/** The reading entries. */
export const READING_ENTRIES = [
  {
    ...route('fileImage', 'GET', '/api/image/*'),
    params: browsePathParams,
    query: shareQuerySchema,
    response: z.instanceof(Uint8Array),
    // PNG, JPEG, GIF or WebP: an image result over MCP, typed per reply.
    contentType: 'image/*',
    auth: KEY_SESSION_OR_BEARER,
    kind: 'read',
  },
  {
    ...route('downloadLink', 'GET', '/api/download-link/*'),
    params: browsePathParams,
    query: shareQuerySchema,
    response: downloadLinkResponseSchema,
    auth: INSIDER_OR_BEARER,
    kind: 'read',
  },
  {
    ...route('guide', 'GET', '/api/guide'),
    response: z.string(),
    contentType: 'text/markdown',
    auth: INSIDER_OR_BEARER,
    kind: 'read',
  },
] as const;
