/**
 * conversationOf on rows that are easy to get wrong: a second pass, null fields, subagents, and what an editor adds.
 */

import { describe, expect, it } from 'vitest';

import { claude, from, result, text, user } from '../test/logRows.js';
import { conversationOf } from './conversation.js';

describe('conversationOf, on what it filed itself', () => {
  it.each<[string, object]>([
    ['the answers to a question', { answers: { 'Which?': 'This' } }],
    ['an edited plan', { planWasEdited: true }],
  ])('keeps %s beside a part left out', (_name, toolUseResult) => {
    const row = user([result('Theirs'), { type: 'thinking' }], {
      toolUseResult,
    });
    const once = conversationOf(row);
    expect(once).toEqual({
      keep: true,
      recognised: true,
      row: user([result('Theirs')], { toolUseResult }),
    });
    expect(once.keep && conversationOf(once.row)).toEqual(once);
  });
});

it("drops a tool's own data beside a refusal with a reason", () => {
  const refusal = result(
    "The user doesn't want to proceed with this tool use. To tell you how to proceed, the user said:\nNo",
  );
  const row = user([refusal, { type: 'thinking' }], {
    toolUseResult: { stdout: 'secret' },
  });
  expect(conversationOf(row)).toEqual({
    keep: true,
    recognised: true,
    row: user([refusal]),
  });
});

describe('conversationOf, on optional fields that are null', () => {
  const none = { origin: null, isMeta: null, toolUseResult: null };

  it('still leaves out what is not conversation', () => {
    expect(
      conversationOf(user([result('ok')], { ...none, isSidechain: true })),
    ).toEqual({ keep: false, why: 'subagent' });
    expect(conversationOf(user([result('ok')], none))).toEqual({
      keep: false,
      why: 'tool result',
    });
    expect(
      conversationOf(claude([{ type: 'thinking', text: null }], none)),
    ).toEqual({ keep: false, why: 'reasoning' });
  });

  it('still keeps what a person writes', () => {
    expect(conversationOf(user('Hello', none))).toMatchObject({
      keep: true,
      recognised: true,
    });
  });
});

it.each<[string, Record<string, unknown>]>([
  ['in a form it does not know', { type: 'user' }],
  [
    'that waited while Claude was at work',
    {
      type: 'attachment',
      attachment: { type: 'queued_command', prompt: 'Look into this' },
    },
  ],
])('leaves out a subagent row %s', (_name, row) => {
  expect(conversationOf({ ...row, isSidechain: true })).toEqual({
    keep: false,
    why: 'subagent',
  });
});

describe('conversationOf, on what an editor adds to a message', () => {
  const selection = text(
    '<ide_selection>The user selected lines 1 to 2:\nconst a = 1;</ide_selection>',
  );
  const opened = text('<ide_opened_file>src/a.ts</ide_opened_file>');

  it.each([{}, from('human')])('leaves it out (%j)', (over) => {
    expect(
      conversationOf(user([selection, opened, text('Explain this')], over)),
    ).toMatchObject({ keep: true, row: user([text('Explain this')], over) });
  });

  it('keeps such a block where Claude writes one', () => {
    const row = claude([selection]);
    expect(conversationOf(row)).toMatchObject({ keep: true, row });
  });

  it("keeps a person's own words about such a block", () => {
    const row = user([text('<ide_selection> what is this?')]);
    expect(conversationOf(row)).toMatchObject({ keep: true, row });
  });
});
