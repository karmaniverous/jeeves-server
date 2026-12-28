/**
 * The transcript chunk made from what Claude sent of a conversation itself, where the network of a claude.ai project's main chat shuts the plugin's hooks off and where they failed (server spec 3.23, Design 19). Claude copies the messages by hand, so what is missing or slipped is made up for: the text is what counts. Pure.
 *
 * @packageDocumentation
 */

import { createHash } from 'node:crypto';

import type { TranscriptBody } from '@karmaniverous/jeeves-server-core';
import { z } from 'zod';

import { packageVersion } from '../../util/packageVersion.js';
import { TRANSCRIPT_TYPE } from './receive.js';

/** One message of the call. */
type Message = TranscriptBody['messages'][number];

/** What such a chunk names as its sender: Claude, not a plugin's hook. */
const CLIENT = { name: 'jeeves-server-transcript', version: packageVersion };

/** A UUID (version 8, of one's own making) from texts, the same each time. */
const uuidOf = (...parts: readonly string[]): string => {
  const hex = createHash('sha256').update(parts.join('\n')).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
};

/** A user row's origin, by who said it; none where that can't be told. */
const ORIGINS: Partial<Record<string, { kind: string }>> = {
  user: { kind: 'human' },
  // What a notice's origin says is left out when it is filed.
  other: { kind: 'peer' },
};

/** A message as a row of the shape Claude Code logs. */
const rowOf = (
  { id = '', at = '', from = '', text }: Message,
  { session, cwd }: { session: string; cwd: string },
  now: string,
): Record<string, unknown> => {
  const who = from.trim().toLowerCase();
  const origin = Object.hasOwn(ORIGINS, who) ? ORIGINS[who] : undefined;
  const time = Date.parse(at);
  return {
    parentUuid: null,
    isSidechain: false,
    uuid: z.uuid().safeParse(id).success
      ? id
      : uuidOf(session, id, at, who, text),
    timestamp: Number.isNaN(time) ? now : new Date(time).toISOString(),
    sessionId: session,
    cwd,
    ...(who === 'claude' || who === 'assistant'
      ? {
          type: 'assistant',
          message: { role: 'assistant', content: [{ type: 'text', text }] },
        }
      : {
          type: 'user',
          message: { role: 'user', content: text },
          ...(origin && { origin }),
        }),
  };
};

/**
 * The chunk that `/event` would get.
 *
 * @param body - What Claude sent.
 * @param now - The time, ISO, for a message that doesn't say when.
 * @returns The chunk. Its offsets count from 0, since Claude doesn't know the
 *   log's; they only matter for a line in parts.
 */
export const chunkOf = (
  { session, cwd = '/', messages }: TranscriptBody,
  now: string,
): Record<string, unknown> => {
  const place = { session, cwd: cwd === '' ? '/' : cwd };
  const lines = messages
    .filter(({ text }) => text.trim() !== '')
    .map((message) => JSON.stringify(rowOf(message, place, now)));
  return {
    type: TRANSCRIPT_TYPE,
    v: 1,
    sessionId: session,
    agentId: null,
    participant: null,
    cwd: place.cwd,
    offset: 0,
    endOffset: lines.reduce(
      (end, line) => end + Buffer.byteLength(line) + 1,
      0,
    ),
    lines,
    part: null,
    keyVia: 'pass',
    client: CLIENT,
    final: false,
  };
};
