// @vitest-environment node
/**
 * The SDK's `{ bearer }` credential against the real app (T19; Decisions 48, 59): an insider's MCP key reaches the entries that accept one (`browse`, `fileContent`, `fileUpload`, `raw`), sent as `Authorization: Bearer` and never as `k`; an entry that takes no MCP key gets no credential (401), as a public entry gets none (`authStatus` answers anonymous, as for `{ key }`); a bearer token that is no MCP key is refused (401).
 */

import {
  isServerError,
  type ServerClient,
} from '@karmaniverous/jeeves-server-sdk';
import { createServerClient } from '@karmaniverous/jeeves-server-sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MCP_KEYS, type McpWire, startMcpWire } from '../../testing/mcpWire.js';
import { failure, injectFetch, SDK_BASE_URL, SDK_KEYS } from './sdkHarness.js';

let mcp: McpWire;
let bearer: ServerClient;
let root: string;
/** Every request the bearer client sent: URL and authorization header. */
const sent: { url: string; authorization: string | null }[] = [];

beforeAll(async () => {
  mcp = await startMcpWire();
  root = mcp.wire.rootUrl.slice(1);
  const inject = injectFetch(mcp.wire.app);
  bearer = createServerClient({
    baseUrl: SDK_BASE_URL,
    auth: { bearer: MCP_KEYS.admin },
    fetch: (input, init) => {
      sent.push({
        url: input,
        authorization: new Headers(init.headers).get('authorization'),
      });
      return inject(input, init);
    },
  });
});

afterAll(async () => {
  await mcp.wire.close();
});

describe('SDK round trip: the bearer credential (an MCP key)', () => {
  it('is sent as a bearer header, never as k', async () => {
    sent.length = 0;
    await bearer.browse({ '*': `${root}/public` });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).not.toMatch(/[?&]k=/);
    expect(sent[0]?.authorization).toBe(`Bearer ${MCP_KEYS.admin}`);
  });

  it('is not sent to a public entry (authStatus answers anonymous)', async () => {
    sent.length = 0;
    await expect(bearer.authStatus()).resolves.toMatchObject({
      authenticated: false,
    });
    expect(sent[0]?.authorization).toBeNull();
  });

  it('reads, lists and uploads on the entries that accept an MCP key', async () => {
    await expect(
      bearer.browse({ '*': `${root}/public` }),
    ).resolves.toMatchObject({ path: `${root}/public` });
    await expect(
      bearer.fileContent({ '*': `${root}/public/shared.md`, raw: '1' }),
    ).resolves.toMatchObject({ type: 'markdown' });
    const bytes = new Uint8Array([1, 2, 3]);
    await expect(
      bearer.fileUpload({ '*': `${root}/public/bearer.bin`, body: bytes }),
    ).resolves.toMatchObject({ size: 3 });
    await expect(
      bearer.raw({ '*': `${root}/public/bearer.bin` }),
    ).resolves.toEqual(bytes);
  });

  it('sends nothing to an entry that takes no MCP key, which then answers 401', async () => {
    sent.length = 0;
    const refused = await failure(
      bearer.share({ path: `/${root}/public/shared.md` }),
    );
    expect(isServerError(refused) && refused.status).toBe(401);
    expect(sent[0]?.authorization).toBeNull();
  });

  it('is refused when the token is no MCP key', async () => {
    const machineKeyAsBearer = createServerClient({
      baseUrl: SDK_BASE_URL,
      auth: { bearer: SDK_KEYS.admin },
      fetch: injectFetch(mcp.wire.app),
    });
    const refused = await failure(
      machineKeyAsBearer.browse({ '*': `${root}/public` }),
    );
    expect(refused).toMatchObject({ status: 401, code: 'SERVER_UNAUTHORIZED' });
  });
});
