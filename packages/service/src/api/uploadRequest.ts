/**
 * A `fileUpload` request before its body is read (Decisions 46, 53): an `onRequest` hook, added after the access hook, refuses a declared `Content-Length` over `files.uploadMaxMb` (413 `SERVER_TOO_LARGE`) and reads a body sent without a `Content-Type` (as `curl -T` sends it) as `application/octet-stream`; `requireUploadSize` checks the bytes of a body sent without a length. Reads config.
 *
 * @remarks
 * The catalog's `bodyLimit` is the fixed 100 MiB ceiling; config can only
 * lower it, so the configured limit is checked here, from the header, before
 * a byte of the body is read, and again by the handler for a chunked body,
 * which declares no length.
 *
 * @packageDocumentation
 */

import { FILE_UPLOAD_CONTENT_TYPE } from '@karmaniverous/jeeves-server-core';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { getConfig } from '../config/index.js';
import { matchCatalogRequest } from './catalogMatch.js';
import { TooLarge } from './errors.js';

/** One mebibyte. */
const MiB = 1024 * 1024;

/**
 * Refuse an upload larger than `files.uploadMaxMb`.
 *
 * @param bytes - The upload's size in bytes.
 * @throws `SERVER_TOO_LARGE` (413) when it is over the limit.
 */
export function requireUploadSize(bytes: number): void {
  const maxMb = getConfig().files.uploadMaxMb;
  if (bytes > maxMb * MiB)
    throw new TooLarge(
      `The upload is ${String(bytes)} bytes, over the ${String(maxMb)} MiB limit (files.uploadMaxMb)`,
    );
}

/**
 * Check a `fileUpload` request before its body is read; other requests
 * pass untouched.
 *
 * @param request - The request (routed).
 */
function checkUploadRequest(request: FastifyRequest): void {
  if (matchCatalogRequest(request).name !== 'fileUpload') return;
  const length = request.headers['content-length'];
  if (length !== undefined) requireUploadSize(Number(length));
  request.headers['content-type'] ??= FILE_UPLOAD_CONTENT_TYPE;
}

/**
 * Add the upload hook to the catalog scope, after the access hook, so an
 * unauthenticated upload is refused as such before its size is looked at.
 *
 * @param app - The catalog scope.
 */
export function addUploadHook(app: FastifyInstance): void {
  app.addHook('onRequest', (request, _reply, done) => {
    checkUploadRequest(request);
    done();
  });
}
