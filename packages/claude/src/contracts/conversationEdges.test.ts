import { describe, expect, it } from 'vitest';

import { claude, result, user } from '../test/logRows.js';
import { conversationOf } from './conversation.js';

it.each<[string, object[]]>([
  ['the whole row is kept', []],
  ['a part is left out', [{ type: 'thinking' }]],
])(
  "drops a tool's own data beside a refusal when %s",
  {
    meta: {
      harm: 'access',
      catches:
        "A tool's output is saved along with the words of a person who refused it.",
    },
  },
  (_name, more) => {
    const refusal = result(
      "The user doesn't want to proceed with this tool use. To tell you how to proceed, the user said:\nNo",
    );
    const row = user([refusal, ...more], {
      toolUseResult: { stdout: 'secret' },
    });
    expect(conversationOf(row)).toEqual({
      keep: true,
      recognised: true,
      row: user([refusal]),
    });
  },
);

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
  ])(
    'still leaves out %s',
    {
      meta: {
        harm: 'access',
        catches:
          'A tool result with empty fields passes as conversation and is saved.',
      },
    },
    (_name, row, why) => {
      expect(conversationOf(row)).toEqual({ keep: false, why });
    },
  );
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
])(
  'leaves out a subagent row %s',
  {
    meta: {
      harm: 'access',
      catches:
        "A subagent's prompt passes as something the person said and is saved.",
    },
  },
  (_name, row) => {
    expect(conversationOf({ ...row, isSidechain: true })).toEqual({
      keep: false,
      why: 'subagent',
    });
  },
);
