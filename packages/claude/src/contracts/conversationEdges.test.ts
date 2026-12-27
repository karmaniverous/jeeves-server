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

it.each<[string, object[]]>([
  ['the whole row is kept', []],
  ['a part is left out', [{ type: 'thinking' }]],
])("drops a tool's own data beside a refusal when %s", (_name, more) => {
  const refusal = result(
    "The user doesn't want to proceed with this tool use. To tell you how to proceed, the user said:\nNo",
  );
  const row = user([refusal, ...more], { toolUseResult: { stdout: 'secret' } });
  expect(conversationOf(row)).toEqual({
    keep: true,
    recognised: true,
    row: user([refusal]),
  });
});

it('judges a row by what is kept of it', () => {
  const row = user(
    [
      text('<task-notification><relay from="x">'),
      text('Base directory for this skill'),
    ],
    { isMeta: true },
  );
  expect(conversationOf(row)).toEqual({ keep: false, why: 'notice' });
});

describe('conversationOf, on optional fields that are null', () => {
  const none = { origin: null, isMeta: null, toolUseResult: null };

  it.each<[string, Record<string, unknown>, string]>([
    [
      'a tool result',
      user([{ ...result('ok'), text: null, name: null }], none),
      'tool result',
    ],
    [
      'a nameless call',
      claude([{ type: 'tool_use', name: null }]),
      'tool call',
    ],
    ['a skill', user('Base directory', { ...none, isMeta: true }), 'notice'],
    [
      'reasoning',
      {
        type: 'assistant',
        message: { model: null, content: [{ type: 'thinking' }] },
        isSidechain: null,
        isCompactSummary: null,
        isApiErrorMessage: null,
      },
      'reasoning',
    ],
    [
      'a notice that waited',
      {
        type: 'attachment',
        attachment: {
          type: 'queued_command',
          prompt: '<task-notification>x',
          commandMode: null,
          origin: null,
          isMeta: null,
        },
      },
      'notice',
    ],
    [
      'a result in a form it does not know',
      user([result(['x'])]),
      'tool result',
    ],
  ])('still leaves out %s', (_name, row, why) => {
    expect(conversationOf(row)).toEqual({ keep: false, why });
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
  const added = [
    selection,
    text(
      '<ide_opened_file>The user opened src/a.ts in the IDE.</ide_opened_file>',
    ),
    text('<terminal name="zsh">npm test</terminal>'),
    text('<browser tabGroupId="1">A page</browser>'),
    text('<browser_instruction>Use it</browser_instruction>'),
    text(
      '<terminal name="a">x</terminal>\n<browser tabGroupId="1">y</browser>',
    ),
  ];

  it.each([{}, from('human')])('leaves it out (%j)', (over) => {
    expect(
      conversationOf(user([...added, text('Explain this')], over)),
    ).toMatchObject({ keep: true, row: user([text('Explain this')], over) });
  });

  it('keeps such a block where Claude writes one', () => {
    const row = claude([selection]);
    expect(conversationOf(row)).toMatchObject({ keep: true, row });
  });

  it.each([
    '<ide_selection> what is this?',
    '<ide_selection>Mine</ide_selection>',
    '<terminal>Mine</terminal>',
    '<browser>Mine</browser>',
    '<terminal name="a">x</terminal> Why? <terminal name="b">y</terminal>',
  ])("keeps a person's own words about such a block (%s)", (words) => {
    const row = user([text(words)]);
    expect(conversationOf(row)).toMatchObject({ keep: true, row });
  });
});
