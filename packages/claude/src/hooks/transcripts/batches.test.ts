import { describe, expect, it } from 'vitest';

import { filled } from '../../test/filled.js';
import { TEMPLATES } from '../text.js';
import { type Batch, batchesOf, MAX_FILES, MAX_TEXT_BYTES } from './batches.js';

const ID = '0b9d9d5e-6f0f-4a4c-8b1e-2f6d1c7a9e10';

/** Log rows, each ending where the next begins. */
const lines = (...rows: object[]) =>
  rows.map((row, i) => ({
    text: JSON.stringify({
      uuid: ID,
      timestamp: '2026-12-14T05:30:00.000Z',
      type: 'user',
      ...row,
    }),
    start: i * 10,
    end: (i + 1) * 10,
  }));

const saying = (content: unknown, more: object = {}) => ({
  message: { content },
  ...more,
});

const texts = (batches: readonly Batch[]) =>
  batches.map(({ messages }) => messages.map(({ text }) => text));

describe('batchesOf', () => {
  it.each([
    ['user', { origin: { kind: 'human' } }],
    ['other', { origin: { kind: 'task-notification' } }],
    ['unknown', {}],
    ['claude', { type: 'assistant' }],
  ])('says that it was %s', (from, more) => {
    expect(batchesOf(lines(saying('a', more)))).toEqual([
      {
        messages: [{ id: ID, at: '2026-12-14T05:30:00.000Z', from, text: 'a' }],
        end: 10,
      },
    ]);
  });

  it.each<[string, unknown, string]>([
    [
      'texts, without pictures',
      [
        { type: 'text', text: 'a' },
        { type: 'image', source: {} },
        { type: 'text', text: 'b' },
      ],
      'a\n\nb',
    ],
    [
      'what Claude says with a tool',
      [
        {
          type: 'tool_use',
          name: 'mcp__x__post_message',
          input: { text: 'posted' },
        },
      ],
      'posted',
    ],
    [
      'a question put with another',
      [{ type: 'tool_use', name: 'AskUserQuestion', input: { q: 1 } }],
      '{"q":1}',
    ],
    [
      'the answer',
      [{ type: 'tool_result', content: [{ type: 'text', text: 'yes' }] }],
      'yes',
    ],
  ])('has %s as text', (_, content, text) => {
    expect(texts(batchesOf(lines(saying(content))))).toEqual([[text]]);
  });

  it('leaves out what says nothing, or is no row it knows', () => {
    expect(
      batchesOf([
        ...lines(saying(' '), saying([{ type: 'image' }]), { type: 'system' }),
        { text: 'no JSON', start: 30, end: 40 },
      ]),
    ).toEqual([]);
  });

  it('fills a call before it starts the next, and stops at the last', () => {
    const long = 'x'.repeat(MAX_TEXT_BYTES - 1000);
    const batches = batchesOf(
      lines(
        saying('a'),
        saying(long),
        ...Array.from({ length: MAX_FILES }, () => saying(long)),
      ),
    );
    expect(texts(batches)).toEqual([
      ['a', long],
      ...Array.from({ length: MAX_FILES - 1 }, () => [long]),
    ]);
    expect(batches.map(({ end }) => end)).toEqual([20, 30]);
  });

  it('cuts a message that is too long, in words that say so', () => {
    const [[text]] = texts(batchesOf(lines(saying('é'.repeat(30_000)))));
    const kept = text.indexOf('\n\n');
    expect(text.slice(kept + 2)).toBe(
      filled(TEMPLATES.sharingOutboxCut, { count: String(30_000 - kept) }),
    );
    // None that `Read` would cut, at 25,000 tokens.
    expect(Buffer.byteLength(JSON.stringify(text))).toBeLessThan(21_000);
  });
});
