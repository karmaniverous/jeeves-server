import { describe, expect, it } from 'vitest';

import { conversationOf } from '../../contracts/conversation.js';
import { hookInputSchema } from '../input.js';
import { originOf, rowOf } from './projectRows.js';

const NOW = '2026-12-15T00:00:00.000Z';

const input = (rest: object) =>
  hookInputSchema.parse({
    session_id: 's1',
    cwd: '/w',
    hook_event_name: 'x',
    ...rest,
  });

/** What Claude says with a tool, as the row has it. */
const spoken = (tool_name: string, tool_input: object): unknown =>
  rowOf(input({ tool_name, tool_input, tool_use_id: 't1' }), NOW)?.message;

const saying = (text: string) => ({
  role: 'assistant',
  content: [{ type: 'text', text }],
});

describe('rowOf', () => {
  it('makes a prompt a row as Claude Code logs it, kept as conversation', () => {
    const row = rowOf(
      input({
        prompt: '<message trigger="true" from="human">Hi</message>',
        prompt_id: 'p1',
      }),
      NOW,
    );
    expect(row).toEqual({
      type: 'user',
      uuid: expect.stringMatching(
        /^[\da-f]{8}-[\da-f]{4}-8[\da-f]{3}-8[\da-f]{3}-[\da-f]{12}$/,
      ) as string,
      parentUuid: null,
      isSidechain: false,
      timestamp: NOW,
      sessionId: 's1',
      cwd: '/w',
      origin: { kind: 'human' },
      message: {
        role: 'user',
        content: '<message trigger="true" from="human">Hi</message>',
      },
    });
    expect(conversationOf(row ?? {}).keep).toBe(true);
  });

  it('gives an event the same id each time, and each event its own', () => {
    const id = (rest: object, now = NOW) => rowOf(input(rest), now)?.uuid;
    const later = '2026-12-15T00:00:01.000Z';
    expect(id({ prompt: 'a', prompt_id: 'p1' }, later)).toBe(
      id({ prompt: 'a', prompt_id: 'p1' }),
    );
    const ids = [
      id({ prompt: 'a', prompt_id: 'p1' }),
      id({ prompt: 'a', prompt_id: 'p1', session_id: 's2' }),
      id({ prompt: 'a', prompt_id: 'p2' }),
      id({ prompt: 'a' }),
      id({ prompt: 'a' }, later),
      id({ prompt: 'b' }),
      id({
        tool_name: 'x__post_message',
        tool_input: { text: 'a' },
        tool_use_id: 't1',
      }),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each([
    ['post_message', { text: 'Done.' }, 'Done.'],
    ['edit_message', { text: 'Done!', message_id: 'm' }, 'Done!'],
    [
      'start_thread',
      { title: 'Fix it', instructions: 'Do so.' },
      'Fix it\n\nDo so.',
    ],
    ['start_thread', { instructions: 'Do so.' }, 'Do so.'],
    [
      'request_decision',
      {
        question: 'Which?',
        options: [
          { label: 'A', consequence: 'Fast' },
          { label: 'B', description: 'Slow' },
          { label: 'C' },
          'D',
        ],
      },
      'Which?\n- A: Fast\n- B: Slow\n- C\n- "D"',
    ],
    ['ask_decision', { question: 'Which?' }, 'Which?'],
    // In forms not known.
    ['post_widget', { rows: [1] }, '{"rows":[1]}'],
    ['post_message', { body: 'x' }, '{"body":"x"}'],
  ])('gives what %s says as text (%j)', (tool, said, text) => {
    expect(spoken(`mcp__host__${tool}`, said)).toEqual(saying(text));
  });

  it('is none for another tool, or none', () => {
    expect(spoken('mcp__host__server_search', { text: 'x' })).toBeUndefined();
    expect(spoken('constructor', {})).toBeUndefined();
    expect(rowOf(input({}), NOW)).toBeNull();
  });
});

describe('originOf', () => {
  it.each([
    [
      '<message from="peer">a</message><message trigger="true" from="human">b',
      'human',
    ],
    [
      '<message from="human">a</message><message trigger="true" from="coordinator">b',
      'task-notification',
    ],
    ['<wake reason="timer">', 'task-notification'],
    ['<relay from="coordinator">', 'task-notification'],
  ])('reads %s as %s', (prompt, kind) => {
    expect(originOf(prompt)).toEqual({ kind });
  });

  it('says nothing of a prompt without an envelope', () => {
    expect(originOf('Compare <wakeful> and from="human".')).toBeUndefined();
  });
});
