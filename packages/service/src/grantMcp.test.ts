import { INITIALIZE, rpcTo } from '@karmaniverous/jeeves/mcp/testing';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import type { ActiveAuthorizationServer } from './services/authorizationServer/runtime.js';
import {
  disableAuthorizationServer,
  enableAuthorizationServer,
  grantFor,
} from './testing/grantWire.js';
import { bearer } from './testing/mcpClient.js';
import { type McpWire, startMcpWire } from './testing/mcpWire.js';

let mcp: McpWire;
let as: ActiveAuthorizationServer;

beforeAll(async () => {
  mcp = await startMcpWire();
});

beforeEach(async () => {
  mcp.wire.reset();
  mcp.apply();
  as = await enableAuthorizationServer(mcp);
});

afterEach(() => {
  disableAuthorizationServer(mcp);
});

afterAll(async () => {
  await mcp.wire.close();
});

/** A token of a fresh grant of the admin insider at a level. */
const tokenAt = async (level: 'read' | 'write' | 'destructive') =>
  (await grantFor(as, level)).tokens.accessToken;

describe('/mcp', () => {
  it(
    'refuses every token while the authorization server is off',
    {
      meta: {
        harm: 'access',
        catches:
          'With the sign-in for apps switched off, tokens issued earlier still open the instance.',
      },
    },
    async () => {
      const token = await tokenAt('read');
      disableAuthorizationServer(mcp);
      const res = await rpcTo(mcp.wire.app, 'initialize', INITIALIZE, {
        headers: bearer(token),
      });
      expect(res.statusCode).toBe(401);
      as = await enableAuthorizationServer(mcp);
    },
  );
});
