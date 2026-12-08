// @vitest-environment node
/**
 * A `metadata` refusal's service-log line through the real app (spec 3.19 §6.7, row S3, Decision 165): it names the CIMD fetch's refusal code and, for `redirect` and `http_status`, the HTTP status; `grant_refused`'s reason and the error page stay as they were; and nothing the remote host sent, nor the fetch's message, reaches the log, the event or the page. The CIMD fetch is stubbed, one answer per `client_id`; the log line is observed as written.
 */

import { describe, expect, it, vi } from 'vitest';

import type * as ClientLog from './services/authorizationServer/clientLog.js';
import type * as HttpsFetch from './services/authorizationServer/protocol/httpsFetch.js';
import {
  authorizeQuery,
  enableOAuth,
  eventsOf,
  pkcePair,
  useOAuthWire,
} from './testing/oauth2Client.js';

/** Text only the remote host or the fetch's message carries. */
const MARK = 'REMOTE-TEXT-7f3a';

/** The stubbed transport's answer, by `client_id`. */
const answers = vi.hoisted(() => new Map<string, () => Promise<Response>>());
/** Every service-log line the authorize route wrote about a client. */
const lines = vi.hoisted(() => [] as string[]);

vi.mock(
  './services/authorizationServer/protocol/httpsFetch.js',
  async (importOriginal) => {
    const actual = await importOriginal<typeof HttpsFetch>();
    const httpsFetch: HttpsFetch.FetchLike = (url) =>
      answers.get(url)?.() ??
      Promise.resolve(new Response('', { status: 404 }));
    return { ...actual, httpsFetch };
  },
);

vi.mock(
  './services/authorizationServer/clientLog.js',
  async (importOriginal) => {
    const actual = await importOriginal<typeof ClientLog>();
    const record = (line: string) => {
      lines.push(line);
    };
    return {
      ...actual,
      logClientOutcome: (
        log: Parameters<typeof actual.logClientOutcome>[0],
        outcome: ClientLog.ClientOutcome,
      ) => {
        actual.logClientOutcome({ info: record, warn: record }, outcome);
        actual.logClientOutcome(log, outcome);
      },
    };
  },
);

const REDIRECT = 'https://a.example/callback';
const idOf = (name: string) => `https://a.example/${name}.json`;
const reply = (body: string | null, init: ResponseInit) => () =>
  Promise.resolve(new Response(body, init));

/** Each case: its fetch answer and the reason its line names. */
const CASES: [string, () => Promise<Response>, string][] = [
  [
    'redirect',
    reply(MARK, { status: 302, headers: { location: `/${MARK}` } }),
    'redirect 302',
  ],
  [
    'http_status',
    reply(`<html>${MARK}</html>`, {
      status: 403,
      headers: { 'cf-mitigated': 'challenge', server: MARK },
    }),
    'http_status 403',
  ],
  ['too_large', reply(MARK.repeat(1000), { status: 200 }), 'too_large'],
  ['network', () => Promise.reject(new Error(MARK)), 'network'],
  [
    'invalid_json',
    reply(`${MARK} not json`, { status: 200 }),
    'invalid_metadata',
  ],
  [
    'invalid_metadata',
    reply(JSON.stringify({ client_id: MARK, redirect_uris: MARK }), {
      status: 200,
    }),
    'invalid_metadata',
  ],
  [
    'client_id_mismatch',
    reply(
      JSON.stringify({
        client_id: `https://a.example/${MARK}.json`,
        redirect_uris: [REDIRECT],
      }),
      { status: 200 },
    ),
    'client_id_mismatch',
  ],
];

const fx = useOAuthWire();

/**
 * Send an authorize request for an allowed client whose document the stub
 * answers, and return the line it logged and what the browser and the event
 * log got.
 */
async function refusalOf(name: string, answer: () => Promise<Response>) {
  const clientId = idOf(name);
  answers.set(clientId, answer);
  await enableOAuth(fx.mcp, { clients: { allow: [clientId] } });
  lines.length = 0;
  const { challenge } = pkcePair();
  const page = await fx.client.authorize(
    authorizeQuery(challenge, { client_id: clientId, redirect_uri: REDIRECT }),
  );
  const event = (await eventsOf(fx.mcp, 'grant_refused')).find(
    (e) => e['clientId'] === clientId,
  );
  return { clientId, page, event };
}

describe('a metadata refusal (Decision 165)', () => {
  it.each(CASES)(
    'logs the fetch reason (%s), the event and page unchanged, no remote text anywhere',
    async (name, answer, logged) => {
      const { clientId, page, event } = await refusalOf(name, answer);
      expect(lines).toEqual([
        `OAuth client refused: "${clientId}" (metadata: ${logged})`,
      ]);
      expect(page.statusCode).toBe(400);
      expect(page.body).toContain(
        'could not be checked: its client metadata document could not be fetched or is not valid.',
      );
      expect(event).toMatchObject({ reason: 'metadata' });
      for (const text of [...lines, page.body, JSON.stringify(event)])
        expect(text).not.toContain(MARK);
    },
  );

  it('logs a non-public address the transport refuses, without its host', async () => {
    const { AddressRefusedError } = await vi.importActual<typeof HttpsFetch>(
      './services/authorizationServer/protocol/httpsFetch.js',
    );
    const { clientId } = await refusalOf('address', () =>
      Promise.reject(new AddressRefusedError(`${MARK}.internal`)),
    );
    expect(lines).toEqual([
      `OAuth client refused: "${clientId}" (metadata: address_refused)`,
    ]);
  });
});
