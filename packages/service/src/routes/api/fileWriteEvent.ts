/**
 * The event a whole-file write logs (Decisions 98, 103): `file_written` for `fileWrite`, `file_block_edited` for `fileMutate`, with who wrote which browse path, its size and hash, never the content. Logged after the file was replaced, so a log that can't be written (a full disk, the log held open elsewhere) is reported on the server's console and never turns a write that happened into an error: a caller told 500 would write again over a hash that no longer matches. Writes the event log.
 *
 * @packageDocumentation
 */

import type { FastifyRequest } from 'fastify';

import { logOperationEvent } from '../../services/operationEvents.js';
import { actorOf } from './pathOperationContext.js';

/** What a whole-file write wrote. */
interface Written {
  /** The file's browse path. */
  path: string;
  /** Bytes written. */
  size: number;
  /** The hex SHA-256 of the bytes written. */
  sha256: string;
}

/**
 * Log a whole-file write. Never throws.
 *
 * @param kind - `file_written` (`fileWrite`) or `file_block_edited` (`fileMutate`).
 * @param request - The request.
 * @param written - What was written.
 */
export function logFileWrite(
  kind: 'file_written' | 'file_block_edited',
  request: FastifyRequest,
  written: Written,
): void {
  try {
    logOperationEvent({ kind, actor: actorOf(request), ...written });
  } catch (error) {
    console.error(
      `[events] ${kind} of ${written.path} was not logged:`,
      (error as Error).message,
    );
  }
}
