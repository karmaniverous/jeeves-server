import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { transcriptChunk } from '../../contracts/fixtures/index.js';
import { PASS_HEADER } from '../../contracts/pass.js';
import { hangingFetch } from '../../test/eventServer.js';
import type { HookFetch } from '../context.js';
import { EVENT_KEY_HEADER, rejectsContent, sendChunk } from './send.js';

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
  it('posts the chunk with the key locally, and is acknowledged on the transcript route', async () => {
    const fetch = answering(200, '{"matched":"claude-transcript"}');
    expect(
      await sendChunk(
        {
          publicUrl: 'https://j.example',
          credential: { via: 'local', key: 'k1' },
          fetch,
        },
        chunk,
      ),
    ).toEqual({ acked: true });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://j.example/event');
    expect(init).toMatchObject({
      method: 'POST',
      headers: { 'content-type': 'application/json', [EVENT_KEY_HEADER]: 'k1' },
    });
    expect(JSON.parse(init?.body as string)).toEqual(chunk);
  });

  it('sends a pass in its own header, and says what the answer brings besides', async () => {
    const renewed = { pass: 'p2', expiresAt: '2026-12-22T01:00:00.000Z' };
    const target = {
      publicUrl: 'https://j.example',
      credential: { via: 'pass', pass: 'p1' } as const,
    };
    const fetch = answering(
      200,
      JSON.stringify({
        matched: 'claude-transcript',
        sharing: 'on',
        pass: renewed,
      }),
    );
    expect(await sendChunk({ ...target, fetch }, chunk)).toEqual({
      acked: true,
      sharing: 'on',
      pass: renewed,
    });
    expect(fetch.mock.calls[0][1]?.headers).toEqual({
      'content-type': 'application/json',
      [PASS_HEADER]: 'p1',
    });
    expect(
      await sendChunk(
        {
          ...target,
          fetch: answering(200, '{"matched":null,"sharing":"off"}'),
        },
        chunk,
      ),
    ).toEqual({ acked: false, status: 'unmatched', sharing: 'off' });
  });

  it('sends no key in a cloud session', async () => {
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
  });

  it.each([
    ['another route', 200, '{"matched":"claude-record"}', 'unmatched'],
    ['no route', 200, '{"matched":null}', 'unmatched'],
    ['an answer that is not one', 200, 'not json', 'invalid'],
    ['an error status', 401, '{"error":"x"}', 401],
  ])('fails on %s', async (_, status, body, expected) => {
    expect(
      await sendChunk(
        {
          publicUrl: 'https://j.example',
          credential: { via: 'local', key: 'k' },
          fetch: answering(status, body),
        },
        chunk,
      ),
    ).toEqual({ acked: false, status: expected });
  });

  it('fails as network when the request does', async () => {
    const fetch = vi.fn<HookFetch>(() => Promise.reject(new Error('down')));
    expect(
      await sendChunk(
        {
          publicUrl: 'https://j.example',
          credential: { via: 'local', key: 'k' },
          fetch,
        },
        chunk,
      ),
    ).toEqual({ acked: false, status: 'network' });
  });

  it('says when its own timeout ended the send', async () => {
    const hanging = hangingFetch();
    expect(
      await sendChunk(
        {
          publicUrl: 'https://j.example',
          credential: { via: 'local', key: 'k' },
          fetch: hanging,
          timeoutMs: 20,
        },
        chunk,
      ),
    ).toEqual({ acked: false, status: 'network', timedOut: true });
  });

  it('fails on a redirect without following it, so the key goes nowhere else', async () => {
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
        { publicUrl: instance, credential: { via: 'local', key: 'k' }, fetch },
        chunk,
      ),
    ).toEqual({ acked: false, status: 307 });
    expect(keys).toEqual([]);
  });
});

describe('rejectsContent', () => {
  it.each([
    [413, true],
    [400, false],
    [422, false],
    [307, false],
    [401, false],
    [403, false],
    [404, false],
    [429, false],
    [503, false],
    ['network', false],
    ['unmatched', false],
    ['invalid', false],
  ])('%s: %s', (status, expected) => {
    expect(rejectsContent(status)).toBe(expected);
  });
});
