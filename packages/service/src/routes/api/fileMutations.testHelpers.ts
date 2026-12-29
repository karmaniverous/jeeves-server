/**
 * Shared route-test helpers for the `fileMutations` test split: a fake
 * Fastify reply and a handler wrapper that calls `fileMutationHandlers.fileMutate`
 * directly (without the catalog's own request validation).
 *
 * @packageDocumentation
 */

import { vi } from 'vitest';

import { asRouteHandler } from '../../testing/catalogRoutes.js';
import { withErrorBody } from '../../testing/testApp.js';

/**
 * The events the handler logged (`file_block_edited`), newest last: these
 * tests' config has no event log, and {@link setupRoute} imports the
 * handler after this mock is in place.
 */
export const loggedEvents: Record<string, unknown>[] = [];
vi.mock('../../services/operationEvents.js', () => ({
  logOperationEvent: (event: Record<string, unknown>) => {
    loggedEvents.push(event);
  },
}));

export type Reply = ReturnType<typeof createReply>;
export type Handler = (
  request: Record<string, unknown>,
  reply: Reply,
) => Promise<unknown>;

/** A fake Fastify reply that records the status code and sent body. */
export function createReply() {
  let statusCode = 200;
  let sentData: unknown = null;
  const reply = {
    code: (c: number) => {
      statusCode = c;
      return reply;
    },
    send: (data: unknown) => {
      sentData = data;
      return reply;
    },
    get statusCode() {
      return statusCode;
    },
    get sentData() {
      return sentData;
    },
  };
  return reply;
}

/**
 * The fileMutate handler as a route handler: the catalog's request
 * validation is not applied, so these tests reach the handler's own checks.
 */
export async function setupRoute(): Promise<Handler> {
  const { fileMutationHandlers } = await import('./fileMutations.js');
  return withErrorBody(asRouteHandler(fileMutationHandlers.fileMutate));
}
