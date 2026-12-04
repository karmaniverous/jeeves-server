/**
 * `revokeSessions`' own guards, on the handler: without a session secret
 * no cookie can be re-issued, so the route refuses (403); `all` with no
 * public origin can't check the typed host name (500, the operator's
 * hint logged).
 */

import type { FastifyRequest } from 'fastify';
import { describe, expect, it, vi } from 'vitest';

const config = vi.hoisted(() => ({
  sessionSecret: undefined as string | undefined,
  publicUrl: undefined as string | undefined,
  trustProxyHeaders: false,
}));
vi.mock('../../config/index.js', () => ({ getConfig: () => config }));

const { revokeSessionsHandlers } = await import('./revokeSessions.js');

/** A request from an unscoped insider's browser session. */
const request = {
  headers: {},
  access: {
    entry: 'revokeSessions',
    class: 'insider',
    identity: {
      kind: 'session',
      name: 'a@x.test',
      email: 'a@x.test',
      seed: 's',
      scopes: [],
    },
  },
} as unknown as FastifyRequest;

const revoke = (target: 'self' | 'all') =>
  revokeSessionsHandlers.revokeSessions({ body: { target } } as never, request);

describe('revokeSessions guards', () => {
  it('refuses without a session secret (403)', async () => {
    config.sessionSecret = undefined;
    await expect(revoke('self')).rejects.toMatchObject({
      code: 'SERVER_FORBIDDEN',
      statusCode: 403,
    });
  });

  it("refuses 'all' when no public origin is known (500)", async () => {
    config.sessionSecret = 'secret';
    await expect(revoke('all')).rejects.toThrow(/publicUrl/);
  });
});
