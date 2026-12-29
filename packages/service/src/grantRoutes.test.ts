import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import { resolveBearerIdentity } from './auth/bearer.js';
import { createSessionCookie } from './auth/session.js';
import { getConfig } from './config/index.js';
import { GRANT_NOT_FOUND_ERROR } from './routes/api/grants.js';
import type { ActiveAuthorizationServer } from './services/authorizationServer/runtime.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  enableAuthorizationServer,
  grantFor,
} from './testing/grantWire.js';
import { type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;
let as: ActiveAuthorizationServer;

beforeAll(async () => {
  mcp = await startMcpWire();
});

beforeEach(async () => {
  mcp.wire.reset();
  mcp.apply();
  as = await enableAuthorizationServer(mcp, { grantIdleDays: 10 });
});

afterEach(() => {
  disableAuthorizationServer(mcp);
});

afterAll(async () => {
  await mcp.wire.close();
});

/** A browser session of a wire insider. */
const session = (email: string = WIRE_EMAILS.admin) => ({
  cookie: `jeeves_session=${createSessionCookie(email, WIRE_SESSION_SECRET)}`,
});

const list = (headers: Record<string, string> = session()) =>
  mcp.wire.app.inject({ method: 'GET', url: '/api/grants', headers });

const revoke = (id: string, headers: Record<string, string> = session()) =>
  mcp.wire.app.inject({ method: 'DELETE', url: `/api/grants/${id}`, headers });

describe('grantRevoke', () => {
  it(
    'ends the grant at once, its tokens with it',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          '"Disconnect" says that it worked, but the app keeps its access.',
      },
    },
    async () => {
      const { grant, tokens } = await grantFor(as, 'write');
      const res = await revoke(grant.id);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ id: grant.id });
      expect(res.headers['cache-control']).toBe('no-store');
      expect(as.store.get(grant.id)).toBeUndefined();
      expect(
        resolveBearerIdentity(getConfig(), tokens.accessToken, 'mcp'),
      ).toBeUndefined();
      expect((await list()).json()).toEqual([]);
    },
  );

  it(
    "answers 404 for another insider's grant, leaving it",
    {
      meta: {
        harm: 'access',
        catches: "A person can disconnect someone else's app.",
      },
    },
    async () => {
      const { grant } = await grantFor(as, 'write', WIRE_EMAILS.scoped);
      const res = await revoke(grant.id);
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({
        code: 'SERVER_NOT_FOUND',
        message: GRANT_NOT_FOUND_ERROR,
      });
      expect(as.store.get(grant.id)).toBeDefined();
    },
  );
});
