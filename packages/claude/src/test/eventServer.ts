/**
 * A fake instance for transcript hook tests: records each chunk posted to `/event` with its key or pass, and each ticket traded, and answers as a test sets it. Test support only.
 *
 * @packageDocumentation
 */

import { vi } from 'vitest';

import { type Pass, PASS_HEADER, PASS_PATH } from '../contracts/pass.js';
import type { SharingState } from '../contracts/sharing.js';
import type { TranscriptChunk } from '../contracts/transcriptChunk.js';
import type { HookFetch } from '../hooks/context.js';
import { HEALTH_PATH } from '../hooks/transcripts/reach.js';

/** One request `/event` received. */
export interface EventPost {
  chunk: TranscriptChunk;
  key: string | undefined;
  /** Only where it was sent with one. */
  pass?: string;
}

/** A fake `/event`. */
export interface EventServer {
  fetch: ReturnType<typeof vi.fn<HookFetch>>;
  posts: EventPost[];
  /** Answers by call; past the end, the last answer repeats. */
  answers: {
    status: number;
    matched?: string | null;
    sharing?: SharingState;
    pass?: Pass;
  }[];
  /** The tickets sent to be traded. */
  tickets: string[];
  /** How a trade is answered, or what `fetch` throws. */
  trade: { status: number; pass?: Pass } | Error;
  /** What `fetch` throws for every request, where a network refuses them. */
  shut?: Error;
  /** How often it was only tried whether the instance can be reached. */
  tries: number;
}

/** The pass a trade gives, unless told otherwise. */
export const PASS: Pass = {
  pass: 'pass-1',
  expiresAt: '2026-12-22T01:00:00.000Z',
};

/**
 * A fake `/event`, acknowledging every chunk unless told otherwise.
 *
 * @returns The server.
 */
export const eventServer = (): EventServer => {
  const server: EventServer = {
    posts: [],
    answers: [{ status: 200, matched: 'claude-transcript' }],
    tickets: [],
    tries: 0,
    trade: { status: 200, pass: PASS },
    fetch: vi.fn<HookFetch>((url, init) => {
      const isTry = (url as string).endsWith(HEALTH_PATH);
      if (isTry) server.tries += 1;
      const { shut } = server;
      if (isTry)
        return shut === undefined
          ? Promise.resolve(new Response('{}'))
          : Promise.reject(shut);
      if ((url as string).endsWith(PASS_PATH)) {
        const { ticket } = JSON.parse(init?.body as string) as {
          ticket: string;
        };
        server.tickets.push(ticket);
        if (shut !== undefined) return Promise.reject(shut);
        const { trade } = server;
        return trade instanceof Error
          ? Promise.reject(trade)
          : Promise.resolve(
              new Response(JSON.stringify(trade.pass ?? {}), {
                status: trade.status,
              }),
            );
      }
      const headers = (init?.headers ?? {}) as Record<string, string>;
      server.posts.push({
        chunk: JSON.parse(init?.body as string) as TranscriptChunk,
        key: headers['X-Jeeves-Event-Key'],
        ...(headers[PASS_HEADER] ? { pass: headers[PASS_HEADER] } : {}),
      });
      if (shut !== undefined) return Promise.reject(shut);
      const { status, matched, ...more } =
        server.answers[
          Math.min(server.posts.length, server.answers.length) - 1
        ];
      return Promise.resolve(
        new Response(JSON.stringify({ matched: matched ?? null, ...more }), {
          status,
        }),
      );
    }),
  };
  return server;
};

/**
 * A `fetch` that never answers: it fails only when its signal aborts, as a
 * send's timeout ends it.
 *
 * @returns The `fetch`.
 */
export const hangingFetch = () =>
  vi.fn<HookFetch>(
    (_, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new Error('aborted'));
        });
      }),
  );
