// @vitest-environment node
/**
 * Known clients through the real app (spec 3.19 §5.1, §6.7, §7; row S2c; Decisions 158-161, 163, 164): a `KNOWN_CLIENTS` client connects with `clients.allow` empty and is refused with `clients.known: false`; ChatGPT's document as fetched is a public client, and its token requests are answered with and without `client_id`; the consent page names the `client_id`'s host; every authorize outcome writes its service-log line with what admitted the client; and a client taken out of the allowed set is refused at its next refresh. The CIMD fetch is stubbed with the documents as fetched; the log line is observed at the call that writes it.
 */

import { describe, expect, it, vi } from 'vitest';

import { getConfig } from './config/index.js';
import type * as ClientLog from './services/authorizationServer/clientLog.js';
import type * as HttpsFetch from './services/authorizationServer/protocol/httpsFetch.js';
import {
  CHATGPT_CLIENT_DOCUMENT,
  CHATGPT_CLIENT_ID,
  CHATGPT_REDIRECT_URI,
} from './testing/chatgptClientDocument.js';
import { patchConfig } from './testing/grantWire.js';
import {
  authorizeQuery,
  enableOAuth,
  eventsOf,
  MCP_RESOURCE,
  pkcePair,
  useOAuthWire,
} from './testing/oauth2Client.js';
import {
  oauthErrorOf as errorOf,
  oauthFailure as failed,
} from './testing/oauth2Replies.js';

/** The documents the stubbed CIMD fetch serves, by URL. */
const served = vi.hoisted(() => new Map<string, unknown>());
/** Every outcome the authorize route logged. */
const logged = vi.hoisted(() => [] as ClientLog.ClientOutcome[]);

vi.mock(
  './services/authorizationServer/protocol/httpsFetch.js',
  async (importOriginal) => {
    const actual = await importOriginal<typeof HttpsFetch>();
    const httpsFetch: HttpsFetch.FetchLike = (url) => {
      const document = served.get(url);
      return Promise.resolve(
        document === undefined
          ? new Response('', { status: 404 })
          : new Response(JSON.stringify(document), { status: 200 }),
      );
    };
    return { ...actual, httpsFetch };
  },
);

vi.mock(
  './services/authorizationServer/clientLog.js',
  async (importOriginal) => {
    const actual = await importOriginal<typeof ClientLog>();
    return {
      ...actual,
      logClientOutcome: (
        log: Parameters<typeof actual.logClientOutcome>[0],
        outcome: ClientLog.ClientOutcome,
      ) => {
        logged.push(outcome);
        actual.logClientOutcome(log, outcome);
      },
    };
  },
);

/** Zed: a known client with a plain public document. */
const ZED = 'https://zed.dev/oauth/client-metadata.json';
const ZED_REDIRECT = 'http://127.0.0.1/callback';

served.set(CHATGPT_CLIENT_ID, CHATGPT_CLIENT_DOCUMENT);
served.set(ZED, {
  client_id: ZED,
  client_name: 'Zed',
  redirect_uris: [ZED_REDIRECT],
  token_endpoint_auth_method: 'none',
});

const fx = useOAuthWire();

/** ChatGPT's authorize query. */
const chatgpt = {
  client_id: CHATGPT_CLIENT_ID,
  redirect_uri: CHATGPT_REDIRECT_URI,
};

/** Change the running `clients` settings, keeping the grants. */
const setClients = (clients: Record<string, unknown>): void => {
  patchConfig({
    authorizationServer: {
      enabled: true,
      grantDir: getConfig().authorizationServer!.grantDir,
      clients,
    },
  });
};

/** ChatGPT's code exchange, with changes. */
const exchange = (
  code: string,
  verifier: string,
  change: Record<string, string | undefined> = {},
): Record<string, string> => {
  const fields: Record<string, string | undefined> = {
    grant_type: 'authorization_code',
    code,
    redirect_uri: CHATGPT_REDIRECT_URI,
    client_id: CHATGPT_CLIENT_ID,
    code_verifier: verifier,
    resource: MCP_RESOURCE,
    ...change,
  };
  return Object.fromEntries(
    Object.entries(fields).filter(
      (e): e is [string, string] => e[1] !== undefined,
    ),
  );
};

describe('a known client', () => {
  it('connects with clients.allow empty, logged as known, the consent page naming its host', async () => {
    logged.length = 0;
    const { challenge } = pkcePair();
    const started = await fx.client.authorize(
      authorizeQuery(challenge, chatgpt),
    );
    expect(started.statusCode).toBe(302);
    expect(logged).toEqual([{ clientId: CHATGPT_CLIENT_ID, source: 'known' }]);
    const page = await fx.client.continueTo(String(started.headers.location));
    expect(page.body).toContain(
      '<strong>ChatGPT</strong> (from <code>chatgpt.com</code>, answer sent to <code>chatgpt.com</code>)',
    );
  });

  it('is logged as config when clients.allow lists it too', async () => {
    setClients({ allow: [ZED] });
    logged.length = 0;
    const { challenge } = pkcePair();
    const started = await fx.client.authorize(
      authorizeQuery(challenge, { client_id: ZED, redirect_uri: ZED_REDIRECT }),
    );
    expect(started.statusCode).toBe(302);
    expect(logged).toEqual([{ clientId: ZED, source: 'config' }]);
  });

  it('is refused with clients.known false, fetching nothing, logged as notAllowed', async () => {
    await enableOAuth(fx.mcp, { clients: { known: false } });
    logged.length = 0;
    const { challenge } = pkcePair();
    const res = await fx.client.authorize(authorizeQuery(challenge, chatgpt));
    expect(res.statusCode).toBe(400);
    expect(logged).toEqual([
      { clientId: CHATGPT_CLIENT_ID, refused: 'notAllowed' },
    ]);
    expect((await eventsOf(fx.mcp, 'grant_refused'))[0]).toMatchObject({
      clientId: CHATGPT_CLIENT_ID,
      reason: 'notAllowed',
    });
  });

  it('is logged as redirect when it asks for an address it did not register', async () => {
    logged.length = 0;
    const { challenge } = pkcePair();
    await fx.client.authorize(
      authorizeQuery(challenge, {
        ...chatgpt,
        redirect_uri: 'https://chatgpt.com/elsewhere',
      }),
    );
    expect(logged).toEqual([
      { clientId: CHATGPT_CLIENT_ID, refused: 'redirect' },
    ]);
  });

  it('is logged as metadata when its document cannot be fetched', async () => {
    logged.length = 0;
    const { challenge } = pkcePair();
    const missing = 'https://kiro.dev/oauth/client-metadata.json';
    await fx.client.authorize(
      authorizeQuery(challenge, {
        client_id: missing,
        redirect_uri: ZED_REDIRECT,
      }),
    );
    expect(logged).toEqual([{ clientId: missing, refused: 'metadata' }]);
  });

  it.each([
    ['allowed', CHATGPT_CLIENT_ID, 'redirect'],
    ['unlisted', 'https://evil.example/c.json', 'notAllowed'],
  ] as const)(
    'is logged when its redirect_uri does not parse (%s client: %s)',
    async (_name, clientId, refused) => {
      logged.length = 0;
      const { challenge } = pkcePair();
      await fx.client.authorize(
        authorizeQuery(challenge, {
          client_id: clientId,
          redirect_uri: 'nope',
        }),
      );
      expect(logged).toEqual([{ clientId, refused }]);
    },
  );

  it('logs nothing for a request with no client_id', async () => {
    logged.length = 0;
    const { challenge } = pkcePair();
    const res = await fx.client.authorize(
      authorizeQuery(challenge, { client_id: undefined }),
    );
    expect(res.statusCode).toBe(400);
    expect(logged).toEqual([]);
  });
});

describe("ChatGPT's token requests (Decision 161)", () => {
  const codeForChatgpt = () => fx.client.codeFor({ query: chatgpt });

  it('are answered with client_id, a client_assertion beside it ignored', async () => {
    const { code, verifier } = await codeForChatgpt();
    const res = await fx.client.token(
      exchange(code, verifier, {
        client_assertion_type:
          'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
        client_assertion: 'header.payload.signature',
      }),
    );
    expect(res.statusCode).toBe(200);
    expect(res.json<{ scope: string }>().scope).toBe('write offline_access');
  });

  it('are invalid_request without client_id', async () => {
    const { code, verifier } = await codeForChatgpt();
    expect(
      errorOf(
        await fx.client.token(
          exchange(code, verifier, { client_id: undefined }),
        ),
      ),
    ).toEqual(failed('invalid_request'));
  });

  it('are invalid_client at refresh once the known clients are dropped, the grant kept', async () => {
    const { code, verifier } = await codeForChatgpt();
    const tokens = (await fx.client.token(exchange(code, verifier))).json<{
      refresh_token: string;
    }>();
    setClients({ known: false });
    const refresh = {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: CHATGPT_CLIENT_ID,
    };
    expect(errorOf(await fx.client.token(refresh))).toEqual(
      failed('invalid_client'),
    );
    expect(fx.as.store.list()).toHaveLength(1);
    // Allowed again, the same refresh token still works.
    setClients({});
    expect((await fx.client.token(refresh)).statusCode).toBe(200);
  });
});
