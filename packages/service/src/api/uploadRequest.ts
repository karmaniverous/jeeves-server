/**
 * `fileUpload`'s size limit and media type (Decisions 46, 53): hooks on the catalog scope, added after the access hook, refuse a declared `Content-Length` over `files.uploadMaxMb` before the body is read (`onRequest`) and count the bytes of any body as they arrive, so a chunked one stops at the limit (`preParsing`), both with 413 `SERVER_TOO_LARGE`; a body sent without a `Content-Type` (as `curl -T` sends it) is read as `application/octet-stream`; a replace (`replace=1`) without its precondition is refused with 400 before the body is read. Reads config.
 *
 * @remarks
 * The catalog's `bodyLimit` is the fixed 100 MiB ceiling; config can only
 * lower it, so the configured limit is enforced here. Both hooks act only
 * on the entry the access hook recorded, so they run after it: an
 * unauthenticated or share-credential upload is refused as such first.
 *
 * @packageDocumentation
 */

import { Transform } from 'node:stream';

import { FILE_UPLOAD_CONTENT_TYPE } from '@karmaniverous/jeeves-server-core';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { getConfig } from '../config/index.js';
import {
  replacePrecondition,
  type ReplaceQuery,
} from '../routes/api/replacePrecondition.js';
import { TooLarge } from './errors.js';

/** One mebibyte. */
const MiB = 1024 * 1024;

/**
 * Refuse an upload larger than `files.uploadMaxMb`.
 *
 * @param bytes - The upload's size, or the bytes received so far.
 * @throws `SERVER_TOO_LARGE` (413) when it is over the limit.
 */
function requireUploadSize(bytes: number): void {
  const maxMb = getConfig().files.uploadMaxMb;
  if (bytes > maxMb * MiB)
    throw new TooLarge(
      `The upload is over the ${String(maxMb)} MiB limit (files.uploadMaxMb)`,
    );
}

/**
 * True for a `fileUpload` request the access hook admitted.
 *
 * @param request - The request.
 * @returns Whether it is one.
 */
const isUpload = (request: FastifyRequest): boolean =>
  request.access?.entry === 'fileUpload';

/**
 * A pass-through stream that fails once more than `files.uploadMaxMb`
 * has passed.
 *
 * @returns The stream.
 */
function sizeLimited(): Transform {
  let received = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length;
      try {
        requireUploadSize(received);
        callback(null, chunk);
      } catch (error) {
        callback(error as Error);
      }
    },
  });
}

/**
 * Add the upload hooks to the catalog scope, after the access hook.
 *
 * @param app - The catalog scope.
 */
export function addUploadHook(app: FastifyInstance): void {
  app.addHook('onRequest', (request, _reply, done) => {
    if (isUpload(request)) {
      const length = request.headers['content-length'];
      // A replace without its precondition is refused before the body.
      replacePrecondition(
        request.query as ReplaceQuery,
        request.headers['if-match'],
      );
      if (length !== undefined) requireUploadSize(Number(length));
      request.headers['content-type'] ??= FILE_UPLOAD_CONTENT_TYPE;
    }
    done();
  });
  app.addHook('preParsing', (request, _reply, payload, done) => {
    if (!isUpload(request)) {
      done(null, payload);
      return;
    }
    const limited = sizeLimited();
    // pipe() passes no error on: an aborted upload must end the parse.
    payload.on('error', (error) => limited.destroy(error));
    done(null, payload.pipe(limited));
  });
}
