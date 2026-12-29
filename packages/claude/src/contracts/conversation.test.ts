import { describe, expect, it } from 'vitest';

import { claude, from, result, text, user } from '../test/logRows.js';
import { conversationOf } from './conversation.js';

const call = (name: string) => ({ type: 'tool_use', name, input: {} });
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
  ])(
    '%s',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Something that was said is taken for a tool call or a notice, and is left out of the saved conversation.',
      },
    },
    (_name, row) => {
      const said = conversationOf(row);
      expect(said).toMatchObject({ keep: true, recognised: true });
      expect(said.keep && said.row).toBe(row);
    },
  );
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
  ])(
    '%s',
    {
      meta: {
        harm: 'access',
        catches:
          'Tool calls, file contents or reasoning are saved with the conversation, where others can read them.',
      },
    },
    (_name, row, why) => {
      expect(conversationOf(row)).toEqual({ keep: false, why });
    },
  );
});
