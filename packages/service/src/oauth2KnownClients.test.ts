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
  pkcePair,
  useOAuthWire,
} from './testing/oauth2Client.js';
import {
  oauthErrorOf as errorOf,
  oauthFailure as failed,
} from './testing/oauth2Replies.js';
import { codeExchange } from './testing/oauth2Requests.js';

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
): Record<string, string> =>
  codeExchange(code, verifier, {
    client_id: CHATGPT_CLIENT_ID,
    redirect_uri: CHATGPT_REDIRECT_URI,
    ...change,
  });

describe('a known client', () => {
  it(
    'is refused with clients.known false, fetching nothing, logged as notAllowed',
    {
      meta: {
        harm: 'access',
        catches: 'Switching the list of known apps off does not keep them out.',
      },
    },
    async () => {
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
    },
  );
});

describe("ChatGPT's token requests (Decision 161)", () => {
  const codeForChatgpt = () => fx.client.codeFor({ query: chatgpt });

  it(
    'are invalid_client at refresh once the known clients are dropped, the grant kept',
    {
      meta: {
        harm: 'access',
        catches:
          'A known app keeps its access after the list was switched off.',
      },
    },
    async () => {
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
    },
  );
});
