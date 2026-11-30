/**
 * GET /api/events — returns recent event log entries.
 *
 * @packageDocumentation
 */

import { InvalidRequest, Unauthorized } from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { EVENT_KEY_PATH } from '../../auth/credentials.js';
import { getRecentEvents } from '../../services/eventLog.js';
import {
  computeOutsiderKeyWithExpiry,
  computePathKey,
} from '../../util/crypto.js';
import { pathKeyQuery } from '../../util/shareQuery.js';

/** Entries returned when `limit` is missing or not a number. */
export const DEFAULT_EVENTS_LIMIT = 20;

/** Upper bound on `limit`. */
export const MAX_EVENTS_LIMIT = 100;

/** Parse `limit`: default when absent or not a number, clamped to 1–max. */
function parseEventsLimit(raw: string | undefined): number {
  const requested =
    parseInt(raw ?? String(DEFAULT_EVENTS_LIMIT), 10) || DEFAULT_EVENTS_LIMIT;
  return Math.min(Math.max(requested, 1), MAX_EVENTS_LIMIT);
}

/**
 * `listEvents`: recent event log entries. An `admin` entry (the access
 * hook admits only identities with no scopes, Decision 12): unmatched
 * webhook bodies are stored in full and belong to no path a scoped caller
 * could be checked against.
 */
export const eventsHandlers: HandlersFor<'listEvents' | 'eventLink'> = {
  listEvents: ({ query }) =>
    Promise.resolve(
      // Copied to plain objects: the response schema is open (looseObject).
      ok(getRecentEvents(parseEventsLimit(query.limit)).map((e) => ({ ...e }))),
    ),
  /**
   * `eventLink`: the webhook URL signed for `/event` with the caller's own
   * seed, expiring when `expiry` is given (Decision 74). An `admin` entry,
   * so the seed is an unscoped insider's (rotating it invalidates the
   * link) or an unscoped machine key's; `/event` accepts exactly these.
   * Depth and directories never apply.
   */
  eventLink: ({ body }, request) => {
    const seed = request.authSeed;
    if (!seed) throw new Unauthorized('Insider auth required');
    const { expiry } = body;
    if (expiry !== undefined && !/^\d+$/.test(expiry))
      throw new InvalidRequest('expiry must be Unix milliseconds');
    const key = expiry
      ? computeOutsiderKeyWithExpiry(seed, EVENT_KEY_PATH, expiry)
      : computePathKey(seed, EVENT_KEY_PATH);
    return Promise.resolve(
      ok({
        url: `${EVENT_KEY_PATH}?${pathKeyQuery(key, expiry)}`,
        exp: expiry ?? null,
      }),
    );
  },
};
