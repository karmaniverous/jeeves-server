/**
 * A fake instance `/event` for transcript hook tests: records each chunk posted and its key header, and answers as a test sets it. Test support only.
 *
 * @packageDocumentation
 */

import { vi } from 'vitest';

import type { TranscriptChunk } from '../contracts/transcriptChunk.js';
import type { HookFetch } from '../hooks/context.js';

/** One request `/event` received. */
export interface EventPost {
  chunk: TranscriptChunk;
  key: string | undefined;
}

/** A fake `/event`. */
export interface EventServer {
  fetch: ReturnType<typeof vi.fn<HookFetch>>;
  posts: EventPost[];
  /** Answers by call; past the end, the last answer repeats. */
  answers: { status: number; matched?: string | null }[];
}

/**
 * A fake `/event`, acknowledging every chunk unless told otherwise.
 *
 * @returns The server.
 */
export const eventServer = (): EventServer => {
  const server: EventServer = {
    posts: [],
    answers: [{ status: 200, matched: 'claude-transcript' }],
    fetch: vi.fn<HookFetch>((_, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      server.posts.push({
        chunk: JSON.parse(init?.body as string) as TranscriptChunk,
        key: headers['X-Jeeves-Event-Key'],
      });
      const answer =
        server.answers[
          Math.min(server.posts.length, server.answers.length) - 1
        ];
      return Promise.resolve(
        new Response(JSON.stringify({ matched: answer.matched ?? null }), {
          status: answer.status,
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
