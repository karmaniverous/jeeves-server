/**
 * The service-log line of every authorize request that names a `client_id` (spec 3.19 §6.7, Decision 159), so an admin can harvest client IDs with `grep`: `OAuth client refused: "<client_id>" (<reason>)` at `warn` (a `metadata` refusal naming the CIMD fetch's refusal code and, for `redirect` and `http_status`, the HTTP status: `(metadata: http_status 403)`, Decision 165), or `OAuth client allowed: "<client_id>" (<source>)` at `info`. The `client_id` is cut to 300 characters and JSON-quoted, so a CR, LF or quote in it can't forge a line. Writes to the given logger.
 *
 * @packageDocumentation
 */

import type { FastifyBaseLogger } from 'fastify';

import { capArg } from '../../api/errors.js';
import type {
  ClientRefusal,
  ClientSource,
  MetadataFailure,
} from './clients.js';

/**
 * Why an authorize request's client was refused (`grant_refused`'s reason):
 * a refusal of the client itself, or a redirect URI it didn't register.
 */
export type ClientRefusalReason = ClientRefusal | 'redirect';

/**
 * A refused client: `grant_refused`'s reason, and for a `metadata` refusal
 * why the fetch failed (Decision 165).
 */
export type ClientRefusalOutcome =
  | { clientId: string; refused: Exclude<ClientRefusalReason, 'metadata'> }
  | { clientId: string; refused: 'metadata'; failure: MetadataFailure };

/** What became of an authorize request's client. */
export type ClientOutcome =
  ClientRefusalOutcome | { clientId: string; source: ClientSource };

/**
 * The reason in a refusal's line: `grant_refused`'s reason, and for a
 * `metadata` refusal the fetch's code and any HTTP status. Only the closed
 * code and the integer are written, never text the remote host sent.
 *
 * @param refusal - The refusal.
 * @returns The text between the parentheses.
 */
function refusalText(refusal: ClientRefusalOutcome): string {
  if (refusal.refused !== 'metadata') return refusal.refused;
  const { reason, status } = refusal.failure;
  return `metadata: ${reason}${status === undefined ? '' : ` ${String(status)}`}`;
}

/**
 * Write the outcome's line.
 *
 * @param log - The service log.
 * @param outcome - The client and what became of it.
 */
export function logClientOutcome(
  log: Pick<FastifyBaseLogger, 'info' | 'warn'>,
  outcome: ClientOutcome,
): void {
  const named = JSON.stringify(capArg(outcome.clientId));
  if ('refused' in outcome)
    log.warn(`OAuth client refused: ${named} (${refusalText(outcome)})`);
  else log.info(`OAuth client allowed: ${named} (${outcome.source})`);
}
