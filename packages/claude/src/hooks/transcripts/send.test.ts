import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { transcriptChunk } from '../../contracts/fixtures/index.js';
import type { HookFetch } from '../context.js';
import { EVENT_KEY_HEADER, sendChunk } from './send.js';

const chunk = transcriptChunk.valid.main;

/** A `fetch` answering with this status and body. */
const answering = (status: number, body: string) =>
  vi.fn<HookFetch>(() => Promise.resolve(new Response(body, { status })));

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

/** A local server answering with this handler; its URL. */
const serve = async (
  handler: Parameters<typeof createServer>[1],
): Promise<string> => {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
};

describe('sendChunk', () => {
  it(
    'sends no key in a cloud session',
    {
      meta: {
        harm: 'secrets',
        catches:
          'A cloud session sends the text of its key along, although the network adds the real one.',
      },
    },
    async () => {
      const fetch = answering(200, '{"matched":"claude-transcript"}');
      await sendChunk(
        {
          publicUrl: 'https://j.example',
          credential: { via: 'networkSecret' },
          fetch,
        },
        chunk,
      );
      expect(fetch.mock.calls[0][1]?.headers).toEqual({
        'content-type': 'application/json',
      });
    },
  );

  it(
    'fails on a redirect without following it, so the key goes nowhere else',
    {
      meta: {
        harm: 'secrets',
        catches: "A redirect passes the person's key on to another server.",
      },
    },
    async () => {
      const keys: (string | undefined)[] = [];
      const elsewhere = await serve((req, res) => {
        keys.push(req.headers[EVENT_KEY_HEADER.toLowerCase()] as string);
        res.end('{"matched":"claude-transcript"}');
      });
      const instance = await serve((_, res) => {
        res.writeHead(307, { location: `${elsewhere}/event` }).end();
      });
      expect(
        await sendChunk(
          {
            publicUrl: instance,
            credential: { via: 'local', key: 'k' },
            fetch,
          },
          chunk,
        ),
      ).toEqual({ acked: false, status: 307 });
      expect(keys).toEqual([]);
    },
  );
});
