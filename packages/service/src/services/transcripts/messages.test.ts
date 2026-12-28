import {
  conversationOf,
  transcriptChunkSchema,
} from '@karmaniverous/jeeves-server-claude/contracts';
import { transcriptBatch } from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { chunkOf } from './messages.js';

const NOW = '2026-12-14T06:00:00.000Z';
const { main } = transcriptBatch.valid;
const [said] = main.messages;

/** The rows made of messages. */
const rows = (...messages: Parameters<typeof chunkOf>[0]['messages']) =>
  transcriptChunkSchema
    .parse(chunkOf({ ...main, messages }, NOW))
    .lines.map((line) => JSON.parse(line) as Record<string, unknown>);

describe('chunkOf', () => {
  it('makes rows of the conversation, with their ids and times', () => {
    const made = rows(...main.messages);
    expect(made).toMatchObject(
      main.messages.map(({ id, at }) => ({ uuid: id, timestamp: at })),
    );
    expect(made.map((row) => conversationOf(row).keep)).toEqual([true, true]);
  });

  it.each([
    ['user', { type: 'user', origin: { kind: 'human' } }],
    [' User ', { type: 'user', origin: { kind: 'human' } }],
    ['other', { type: 'user', origin: { kind: 'peer' } }],
    ['claude', { type: 'assistant' }],
    ['assistant', { type: 'assistant' }],
  ])('takes %j for who said it', (from, row) => {
    const made = rows({ ...said, from });
    expect(made).toMatchObject([row]);
    // It is filtered once more when it is filed.
    expect(conversationOf(made[0])).toMatchObject({
      keep: true,
      recognised: true,
    });
  });

  it.each([undefined, 'unknown', 'constructor', '__proto__'])(
    'names nobody where it was %j',
    (from) => {
      const [row] = rows({ ...said, from });
      expect(row.type).toBe('user');
      expect(row).not.toHaveProperty('origin');
    },
  );

  it('makes up for what was left out or misspelt', () => {
    const [bare, again, other, slipped] = rows(
      { text: 'a' },
      { text: 'a' },
      { text: 'b' },
      { ...said, id: `${said.id}0`, at: 'yesterday' },
    );
    expect(bare.timestamp).toBe(NOW);
    // The same each time, so that it is filed once.
    expect(again.uuid).toBe(bare.uuid);
    expect(other.uuid).not.toBe(bare.uuid);
    expect(slipped.timestamp).toBe(NOW);
  });

  it('leaves out what says nothing, and copes without a folder', () => {
    expect(rows({ ...said, text: ' \n' }, said)).toHaveLength(1);
    for (const cwd of [undefined, ''])
      expect(chunkOf({ ...main, cwd }, NOW).cwd).toBe('/');
  });
});
