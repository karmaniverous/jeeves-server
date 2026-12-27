/**
 * conversationOf: what of each kind of Claude Code log row is filed.
 */

import { describe, expect, it } from 'vitest';

import { conversationOf } from './conversation.js';

const user = (content: unknown, over: object = {}) => ({
  type: 'user',
  uuid: 'u1',
  message: { role: 'user', content },
  ...over,
});
const claude = (content: unknown, over: object = {}) => ({
  type: 'assistant',
  uuid: 'a1',
  message: { role: 'assistant', model: 'claude-x', content },
  ...over,
});
const text = (t: string) => ({ type: 'text', text: t });
const call = (name: string) => ({ type: 'tool_use', name, input: {} });
const result = (content: unknown) => ({ type: 'tool_result', content });
const from = (kind: string, isMeta?: boolean) => ({
  origin: { kind },
  ...(isMeta && { isMeta }),
});
const REFUSAL =
  "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). ";
const WAKE =
  '<wake reason="mention" current-time="t">\n<message from="human">Hi</message></wake>';
const RELAY =
  '<system-reminder>\nA message\n<coordinator-relay>\n<relay from="coordinator">Hi</relay></coordinator-relay>';

describe('conversationOf keeps, as it is', () => {
  it.each<[string, Record<string, unknown>]>([
    ['typed text', user('Hello')],
    ['text with a picture', user([text('See'), { type: 'image' }])],
    ['a prompt marked human', user('Hello', from('human'))],
    [
      'whatever a person writes, though it begins like a notice',
      user('<task-notification> what is this?', from('human')),
    ],
    ['another session, though marked meta', user('Hi', from('peer', true))],
    ["a project's message", user(WAKE, from('human'))],
    ['a relay', user(RELAY, from('task-notification', true))],
    ['a relay without an origin', user(RELAY, { isMeta: true })],
    [
      'a person who quotes a hand-back',
      user('Why does it say\n[Subagent hand-back]?', from('human')),
    ],
    [
      'another session that quotes one far into its message',
      user(
        `<agent-message from="s1">${'x'.repeat(1500)}\n[Subagent hand-back] The text below is the final report of a subagent`,
        from('peer', true),
      ),
    ],
    [
      'the same in blocks',
      user([text('<bash-stdout> what is this?')], from('human')),
    ],
    [
      'another session that quotes a hand-back in a line',
      user(
        '<agent-message from="s1">Why "[Subagent hand-back] The text below is the final report of a subagent"?',
        from('peer', true),
      ),
    ],
    [
      'another session that quotes one',
      user(
        '<agent-message from="s1">\nIt says\n[Subagent hand-back]\nWhy?',
        from('peer', true),
      ),
    ],
    ["Claude's text", claude([text('Done.')])],
    ['a post in a project', claude([call('mcp__chat__post_message')])],
    ['an edited post', claude([call('mcp__chat__edit_message')])],
    ['a draft shown on a card', claude([call('mcp__chat__post_widget')])],
    ['a decision card', claude([call('mcp__chat__request_decision')])],
    [
      "a decision card in a project's main chat",
      claude([call('mcp__chat__ask_decision')]),
    ],
    ['a question', claude([call('AskUserQuestion')])],
    ['a plan', claude([call('ExitPlanMode')])],
    ['a message tool', claude([call('SendUserMessage')])],
    ['a file sent with a note', claude([call('SendUserFile')])],
    [
      'a plan as the person edited it',
      user([result('Approved')], { toolUseResult: { planWasEdited: true } }),
    ],
    [
      'the same, known by its text',
      user([
        result(
          'User has approved your plan.\n## Approved Plan (edited by user):',
        ),
      ]),
    ],
    [
      'the same, when the edit was not saved',
      user([
        result('User has approved your plan.\nThe plan as the user edited it:'),
      ]),
    ],
    [
      'the answers to a question',
      user([result('Your questions have been answered: ...')], {
        toolUseResult: { questions: [], answers: { 'Which?': 'This' } },
      }),
    ],
    [
      'the reason for a refusal',
      user([
        result(`${REFUSAL}To tell you how to proceed, the user said:\nNo`),
      ]),
    ],
  ])('%s', (_name, row) => {
    const said = conversationOf(row);
    expect(said).toMatchObject({ keep: true, recognised: true });
    expect(said.keep && said.row).toBe(row);
  });
});

describe('conversationOf leaves out', () => {
  it.each<[string, Record<string, unknown>, string]>([
    ['a tool call', claude([call('Bash')]), 'tool call'],
    ['a posting tool of its own', claude([call('post_message')]), 'tool call'],
    ['a nameless tool call', claude([{ type: 'tool_use' }]), 'tool call'],
    ['a server tool', claude([{ type: 'server_tool_use' }]), 'tool call'],
    ['a tool result', user([result('ok')]), 'tool result'],
    [
      'the approval of a plan',
      user([result('User has approved your plan.')], {
        toolUseResult: { planWasEdited: false },
      }),
      'tool result',
    ],
    ['a bare refusal', user([result(REFUSAL)]), 'tool result'],
    [
      'a result that quotes a refusal',
      user([result(`1: ${REFUSAL}the user said: No`)]),
      'tool result',
    ],
    ['reasoning', claude([{ type: 'thinking' }]), 'reasoning'],
    ['hidden reasoning', claude([{ type: 'redacted_thinking' }]), 'reasoning'],
    ['a subagent', claude([text('x')], { isSidechain: true }), 'subagent'],
    [
      "a subagent's report",
      user(
        'Another session sent a message:\n<agent-message from="a1">\n  [Subagent hand-back] The text below is the final report of a subagent',
        from('peer', true),
      ),
      'notice',
    ],
    [
      'a summary',
      user(`Before: ${RELAY}`, { isCompactSummary: true }),
      'notice',
    ],
    ['a skill', user([text('Base directory')], { isMeta: true }), 'notice'],
    [
      'a finished background task',
      user('<task-notification>x', from('task-notification')),
      'notice',
    ],
    ['an older one, unmarked', user('<task-notification>x'), 'notice'],
    [
      'a wake that passes nothing on',
      user('<wake reason="status"></wake>', { isMeta: true }),
      'notice',
    ],
    ['command output', user('<local-command-stdout>x'), 'notice'],
    ['shell output', user('<bash-stdout>x'), 'notice'],
    [
      'an interruption',
      user([text('[Request interrupted by user]')]),
      'notice',
    ],
    [
      'an error',
      claude([text('API Error')], { isApiErrorMessage: true }),
      'notice',
    ],
    [
      'a made-up reply',
      { type: 'assistant', message: { model: '<synthetic>', content: 'x' } },
      'notice',
    ],
    ['a system row', { type: 'system', content: 'x' }, 'system row'],
    ['bookkeeping', { type: 'last-prompt' }, 'bookkeeping'],
    [
      'another attachment',
      { type: 'attachment', attachment: { type: 'date' } },
      'bookkeeping',
    ],
  ])('%s', (_name, row, why) => {
    expect(conversationOf(row)).toEqual({ keep: false, why });
  });
});

describe('conversationOf', () => {
  it('keeps the conversation of a row that holds both', () => {
    const reply = claude([
      { type: 'thinking' },
      text('Looking.'),
      call('Read'),
    ]);
    expect(conversationOf(reply)).toEqual({
      keep: true,
      recognised: true,
      row: claude([text('Looking.')]),
    });
    const answer = user([result('ok'), text('And this')], {
      toolUseResult: { stdout: 'secret' },
    });
    expect(conversationOf(answer)).toEqual({
      keep: true,
      recognised: true,
      row: user([text('And this')]),
    });
  });

  it.each<[string, Record<string, unknown>]>([
    ['without a message', { type: 'user' }],
    ['of an unknown origin', user('x', from('new'))],
    ['of an unknown origin, marked meta', user('x', from('new', true))],
    [
      'queued in an unknown form',
      { type: 'attachment', attachment: { type: 'queued_command', text: 'x' } },
    ],
  ])('keeps a row %s, as not recognised', (_name, row) => {
    expect(conversationOf(row)).toEqual({ keep: true, row, recognised: false });
  });

  it("keeps a person's words beside a notice in another block", () => {
    const row = user([
      text('<task-notification>x</task-notification>'),
      text('Go on'),
    ]);
    expect(conversationOf(row)).toMatchObject({
      keep: true,
      row: user([text('Go on')]),
    });
  });

  it('keeps a block of an unknown type', () => {
    const row = claude([{ type: 'hologram' }]);
    expect(conversationOf(row)).toMatchObject({ keep: true, row });
  });

  const queued = (attachment: object) => ({
    type: 'attachment',
    uuid: 'q1',
    attachment: { type: 'queued_command', ...attachment },
  });

  it('files what a person sent while Claude was at work as their message', () => {
    expect(
      conversationOf(queued({ prompt: 'Also this', commandMode: 'prompt' })),
    ).toEqual({
      keep: true,
      recognised: true,
      row: user('Also this', { uuid: 'q1' }),
    });
    expect(
      conversationOf(queued({ prompt: 'Hi', ...from('peer', true) })),
    ).toMatchObject({ keep: true, row: from('peer', true) });
  });

  it('leaves out a notice that came while Claude was at work', () => {
    expect(
      conversationOf(
        queued({ prompt: 'Task done', commandMode: 'task-notification' }),
      ),
    ).toEqual({ keep: false, why: 'notice' });
  });
});
