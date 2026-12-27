import { describe, expect, it } from 'vitest';

import { claude, text, user } from '../../test/logRows.js';
import type { LogLine } from './logTail.js';
import { saidIn } from './said.js';

const OTHER = 'Jeeves "two"';

/** Lines one byte apart. */
const lines = (...texts: string[]): LogLine[] =>
  texts.map((line, i) => ({ text: line, start: i, end: i + 1 }));

/** The texts left of some rows. */
const left = (...rows: object[]): string[] =>
  saidIn(lines(...rows.map((row) => JSON.stringify(row))), [OTHER]).map(
    (line) => line.text,
  );

const card = (name: string, question: string) =>
  claude([{ type: 'tool_use', name, input: { question } }]);

describe('saidIn', () => {
  it('keeps the conversation as it is, in its place', () => {
    const [a, tool, b] = lines(
      JSON.stringify(user('a')),
      JSON.stringify(claude([{ type: 'tool_use', name: 'Bash', input: {} }])),
      // Not as this module would write it.
      '{ "type": "user", "message": { "content": "b" } }',
    );
    expect(saidIn([a, tool, b], [])).toEqual([a, b]);
  });

  it('writes a row again without what is no conversation', () => {
    const mixed = claude([text('Look:'), { type: 'thinking', thinking: 'x' }]);
    expect(left(mixed).map((line) => JSON.parse(line) as unknown)).toEqual([
      claude([text('Look:')]),
    ]);
  });

  it('keeps a row in no known form, but no line that is none', () => {
    const [odd, ...rest] = lines(
      '{"type":"user","message":7}',
      '"content":"a piece of a tool result"}',
      '[1]',
      'null',
      '',
    );
    expect(saidIn([odd, ...rest], [])).toEqual([odd]);
  });

  it('leaves out rows from before a time', () => {
    const at = (timestamp: string) => JSON.stringify(user('a', { timestamp }));
    const [before, on, none] = lines(
      at('2026-12-15T00:59:59.999+01:00'),
      at('2026-12-15T00:00:00.000Z'),
      JSON.stringify(user('a')),
    );
    expect(saidIn([before, on, none], [], '2026-12-15T00:00:00.000Z')).toEqual([
      on,
      none,
    ]);
  });

  it.each([
    'AskUserQuestion',
    'mcp__host__ask_decision',
    'mcp__my-host__request_decision',
  ])('leaves out a card of %s only when it names another instance', (name) => {
    const other = card(name, `Save to ${OTHER}?`);
    const mine = card(name, 'Which colour?');
    expect(left(other, mine)).toEqual([JSON.stringify(mine)]);
  });

  it("leaves out the answers to such a card, but not the person's words", () => {
    const answers = user([{ type: 'tool_result', content: 'ok' }], {
      toolUseResult: { questions: [], answers: { q: `Save to ${OTHER}` } },
    });
    const words = user(`Use ${OTHER}.`);
    expect(left(answers, words)).toEqual([JSON.stringify(words)]);
  });
});
