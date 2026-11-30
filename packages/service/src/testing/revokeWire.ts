/**
 * The real app for the `revokeSessions` tests (3.17 T9): the MCP wire app ({@link startMcpWire}), reset before each test, with the requests and readings those tests share: a session issued before any revocation, an MCP key, the revocation itself, whether an identity still holds, the fresh cookie a reply sets, the config file and the revocation events in the event log. Test-only.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import type { InjectOptions } from 'fastify';
import { afterAll, beforeAll, beforeEach, expect } from 'vitest';

import { createSessionCookie } from '../auth/session.js';
import { getConfig } from '../config/index.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from '../test/wire/wireFixture.js';
import { MCP_KEYS, type McpWire, startMcpWire } from './mcpWire.js';

/** A request's headers. */
type Headers = Record<string, string>;

/** A wire insider role. */
export type Role = keyof typeof WIRE_EMAILS;

/**
 * A session cookie header issued a minute ago (before any revocation).
 *
 * @param role - Whose session.
 * @param picture - Google picture, if any.
 * @returns The header.
 */
export const oldSession = (role: Role, picture?: string): Headers => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS[role], WIRE_SESSION_SECRET, picture, Date.now() - 60_000)}`,
});

/**
 * An MCP key's bearer header.
 *
 * @param role - Whose key.
 * @returns The header.
 */
export const bearer = (role: keyof typeof MCP_KEYS): Headers => ({
  authorization: `Bearer ${MCP_KEYS[role]}`,
});

/**
 * The fresh session cookie a reply sets, as a request header (asserting it
 * is an HttpOnly session cookie).
 *
 * @param res - The reply.
 * @returns The header.
 */
export function freshCookie(res: { headers: Record<string, unknown> }) {
  const header = String(res.headers['set-cookie']);
  expect(header).toMatch(/^jeeves_session=[^;]+;/);
  expect(header).toMatch(/HttpOnly/);
  return { cookie: header.split(';')[0] };
}

/** The config file as written. */
export const configFile = () =>
  JSON.parse(fs.readFileSync(getConfig().configPath, 'utf8')) as {
    auth: Record<string, unknown>;
    insiders: Record<string, Record<string, unknown>>;
  };

/**
 * Start the app for a test file (reset before each test) and bind the
 * requests the tests make.
 *
 * @returns The app getter and the bound requests.
 */
export function useRevokeWire() {
  let mcp: McpWire;
  beforeAll(async () => {
    mcp = await startMcpWire();
  });
  afterAll(async () => {
    await mcp.wire.close();
  });
  beforeEach(() => {
    mcp.wire.reset();
    mcp.apply();
  });

  const inject = (options: InjectOptions) => mcp.wire.app.inject(options);

  return {
    /** The app (after `beforeAll`). */
    wire: () => mcp.wire,
    /** POST revokeSessions. */
    revoke: (headers: Headers, payload: object) =>
      inject({ method: 'POST', url: '/api/revoke-sessions', headers, payload }),
    /** The status of `drives` (200 while the identity holds), with a `k`. */
    drivesStatus: async (headers: Headers, k?: string) =>
      (
        await inject({
          method: 'GET',
          url: `/api/drives${k ? `?k=${k}` : ''}`,
          headers,
        })
      ).statusCode,
    /** The revocation events in the event log, read through `listEvents`. */
    events: async (headers: Headers) => {
      const res = await inject({
        method: 'GET',
        url: '/api/events?limit=100',
        headers,
      });
      expect(res.statusCode).toBe(200);
      return res
        .json<Record<string, unknown>[]>()
        .filter((e) =>
          ['insider_sessions_revoked', 'mcp_key_rotated'].includes(
            String(e.kind),
          ),
        )
        .map((e) => {
          const rest = { ...e };
          delete rest.ts;
          return rest;
        });
    },
  };
}
