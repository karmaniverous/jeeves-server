/**
 * A scripted OAuth client for the authorization server's tests (spec 3.19 row S2a): the MCP wire app with the authorization server on and a static test client, and each step of a connection as a browser and a client make it (authorize, continue, consent, token, refresh, revoke), through the real routes. Test-only.
 *
 * @packageDocumentation
 */

import { createHash, randomBytes } from 'node:crypto';

import type { Permission } from '@karmaniverous/jeeves-server-core';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

import { createSessionCookie } from '../auth/session.js';
import { getConfig } from '../config/index.js';
import {
  type ActiveAuthorizationServer,
  activeAuthorizationServer,
} from '../services/authorizationServer/runtime.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from '../test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  enableAuthorizationServer,
  TEST_CLIENT_ID,
} from './grantWire.js';
import { type McpWire, startMcpWire } from './mcpWire.js';

/** The wire's public origin: the issuer. */
export const ISSUER = 'https://wire.test';

/** The test client's redirect URI. */
export const REDIRECT_URI = 'https://client.example/callback';

/** `/mcp` on the wire's public origin. */
export const MCP_RESOURCE = `${ISSUER}/mcp`;

/** A form body. */
export const form = (params: Record<string, string>): string =>
  new URLSearchParams(params).toString();

/** The form content type, as a header. */
export const FORM_HEADERS = {
  'content-type': 'application/x-www-form-urlencoded',
} as const;

/**
 * A session cookie of a wire insider, as a request header.
 *
 * @param role - Whose.
 * @returns The header.
 */
export const sessionOf = (
  role: keyof typeof WIRE_EMAILS = 'admin',
): { cookie: string } => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS[role], WIRE_SESSION_SECRET)}`,
});

/** A PKCE pair. */
export const pkcePair = (): { verifier: string; challenge: string } => {
  const verifier = randomBytes(32).toString('base64url');
  return {
    verifier,
    challenge: createHash('sha256').update(verifier).digest('base64url'),
  };
};

/**
 * Turn the authorization server on with the static test client.
 *
 * @param mcp - The MCP wire.
 * @param settings - More `authorizationServer` settings.
 * @returns The running authorization server.
 */
export const enableOAuth = (
  mcp: McpWire,
  settings: Record<string, unknown> = {},
): Promise<ActiveAuthorizationServer> =>
  enableAuthorizationServer(mcp, {
    clients: {
      static: [
        {
          clientId: TEST_CLIENT_ID,
          name: 'Test client',
          redirectUris: [REDIRECT_URI, 'http://localhost/callback'],
        },
      ],
    },
    ...settings,
  });

/** The query of a valid authorize request, with changes. */
export const authorizeQuery = (
  challenge: string,
  change: Record<string, string | undefined> = {},
): Record<string, string> => {
  const query: Record<string, string | undefined> = {
    response_type: 'code',
    client_id: TEST_CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'st-1',
    resource: MCP_RESOURCE,
    scope: 'read write destructive offline_access',
    ...change,
  };
  return Object.fromEntries(
    Object.entries(query).filter(
      (e): e is [string, string] => e[1] !== undefined,
    ),
  );
};

/**
 * The events of one kind in the event log, read as the admin.
 *
 * @param mcp - The MCP wire.
 * @param kind - The kind.
 * @returns The events, newest first.
 */
export async function eventsOf(
  mcp: McpWire,
  kind: string,
): Promise<Record<string, unknown>[]> {
  const res = await mcp.wire.app.inject({
    url: '/api/events?limit=100',
    headers: sessionOf('admin'),
  });
  return res
    .json<Record<string, unknown>[]>()
    .filter((e) => e['kind'] === kind);
}

/** The pending request a redirect to the continue URL names. */
export const requestIdOf = (location: unknown): string =>
  new URL(String(location), ISSUER).searchParams.get('request')!;

/** The parameters of a redirect's `Location`. */
export const locationParams = (res: LightMyRequestResponse): URLSearchParams =>
  new URL(String(res.headers.location)).searchParams;

/** A scripted client on the wire app. */
export interface OAuthClient {
  /** `GET /oauth2/authorize`. */
  authorize(query: Record<string, string>): Promise<LightMyRequestResponse>;
  /** `GET` the continue URL a 302 from authorize names. */
  continueTo(
    location: string,
    headers?: Record<string, string>,
  ): Promise<LightMyRequestResponse>;
  /** The consent `POST`. */
  consent(
    fields: Record<string, string>,
    headers?: Record<string, string>,
  ): Promise<LightMyRequestResponse>;
  /** `POST /oauth2/token`. */
  token(fields: Record<string, string>): Promise<LightMyRequestResponse>;
  /** `POST /oauth2/revoke`. */
  revoke(fields: Record<string, string>): Promise<LightMyRequestResponse>;
  /**
   * Run a connection through to its code: authorize, continue and allow.
   *
   * @returns The code, the PKCE verifier and the request id.
   */
  codeFor(options?: {
    role?: keyof typeof WIRE_EMAILS;
    permission?: Permission;
    query?: Record<string, string | undefined>;
  }): Promise<{ code: string; verifier: string; requestId: string }>;
  /**
   * Run a connection through to its tokens.
   *
   * @returns The token reply.
   */
  connect(options?: {
    role?: keyof typeof WIRE_EMAILS;
    permission?: Permission;
    query?: Record<string, string | undefined>;
  }): Promise<{ access_token: string; refresh_token: string; scope: string }>;
}

/**
 * A scripted client on the MCP wire.
 *
 * @param mcp - The MCP wire.
 * @returns The client.
 */
export function oauthClient(mcp: McpWire): OAuthClient {
  const { app } = mcp.wire;
  const post = (url: string, fields: Record<string, string>) =>
    app.inject({
      method: 'POST',
      url,
      headers: FORM_HEADERS,
      payload: form(fields),
    });
  const client: OAuthClient = {
    authorize: (query) =>
      app.inject({
        url: `/oauth2/authorize?${new URLSearchParams(query).toString()}`,
      }),
    continueTo: (location, headers = sessionOf()) =>
      app.inject({ url: location, headers }),
    consent: (fields, headers = { ...sessionOf(), origin: ISSUER }) =>
      app.inject({
        method: 'POST',
        url: '/oauth2/authorize/continue',
        headers: { ...FORM_HEADERS, ...headers },
        payload: form(fields),
      }),
    token: (fields) => post('/oauth2/token', fields),
    revoke: (fields) => post('/oauth2/revoke', fields),
    codeFor: async ({ role = 'admin', permission = 'write', query } = {}) => {
      const { verifier, challenge } = pkcePair();
      const started = await client.authorize(authorizeQuery(challenge, query));
      expect(started.statusCode).toBe(302);
      const location = String(started.headers.location);
      const requestId = new URL(location, ISSUER).searchParams.get('request')!;
      const shown = await client.continueTo(location, sessionOf(role));
      expect(shown.body).toContain('Allow');
      const allowed = await client.consent(
        { request: requestId, decision: 'allow', permission },
        { ...sessionOf(role), origin: ISSUER },
      );
      expect(allowed.statusCode).toBe(302);
      return {
        code: locationParams(allowed).get('code')!,
        verifier,
        requestId,
      };
    },
    connect: async (options = {}) => {
      const { code, verifier } = await client.codeFor(options);
      const res = await client.token({
        grant_type: 'authorization_code',
        code,
        redirect_uri: options.query?.['redirect_uri'] ?? REDIRECT_URI,
        client_id: TEST_CLIENT_ID,
        code_verifier: verifier,
        resource: MCP_RESOURCE,
      });
      expect(res.statusCode).toBe(200);
      return res.json();
    },
  };
  return client;
}

/** The wire, the running authorization server and a client, per test. */
export interface OAuthFixture {
  /** The MCP wire. */
  readonly mcp: McpWire;
  /** The authorization server running now. */
  readonly as: ActiveAuthorizationServer;
  /** The scripted client. */
  readonly client: OAuthClient;
}

/**
 * Start the MCP wire for a test file and, before each test, reset it and
 * turn the authorization server on with the test client (off after each).
 *
 * @returns The fixture, read inside tests.
 */
export function useOAuthWire(): OAuthFixture {
  let mcp: McpWire | undefined;
  let client: OAuthClient | undefined;
  beforeAll(async () => {
    mcp = await startMcpWire();
    client = oauthClient(mcp);
  });
  beforeEach(async () => {
    mcp!.wire.reset();
    mcp!.apply();
    await enableOAuth(mcp!);
  });
  afterEach(() => {
    disableAuthorizationServer(mcp!);
  });
  afterAll(async () => {
    await mcp!.wire.close();
  });
  return {
    get mcp() {
      return mcp!;
    },
    get as() {
      return activeAuthorizationServer(getConfig())!;
    },
    get client() {
      return client!;
    },
  };
}
