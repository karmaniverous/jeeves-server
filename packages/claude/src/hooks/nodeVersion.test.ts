import { describe, expect, it } from 'vitest';

import { hookInputs, stdinOf } from '../test/hookInputs.js';
import { meetsMinimum, MIN_NODE, nodeCheck } from './nodeVersion.js';

describe('meetsMinimum', () => {
  it.each([
    ['v24.14.0', true],
    ['v24.14.1', true],
    ['v24.22.2', true],
    ['v25.0.0', true],
    ['24.14.0', true],
    ['v24.13.1', false],
    ['v24.5.0', false],
    ['v23.11.0', false],
    ['v22.21.0', false],
    ['v22.11.0', false],
    ['vX', false],
  ])('%s: %s', (version, meets) => {
    expect(meetsMinimum(version)).toBe(meets);
  });

  it('compares the parts the minimum has', () => {
    expect(meetsMinimum('v24', '24.0.0')).toBe(true);
    expect(meetsMinimum('v24.1.0', '24')).toBe(true);
  });
});

describe('nodeCheck', () => {
  it('says nothing on a new enough Node', () => {
    expect(nodeCheck('v24.14.0', stdinOf(hookInputs.sessionStart))).toBeNull();
  });

  it.each([
    ['a session start', stdinOf(hookInputs.sessionStart)],
    ['input that is not JSON', 'oops'],
    ['input without a source', '{}'],
  ])('tells the user and Claude on an older Node, at %s', (_, stdin) => {
    const output = nodeCheck('v22.11.0', stdin);
    expect(output?.systemMessage).toBe(
      `The Jeeves plugin's hooks need Node ${MIN_NODE} or later, and this machine runs Node v22.11.0, so they are off. Install Node ${MIN_NODE} or later and start a new session.`,
    );
    expect(output?.hookSpecificOutput).toEqual({
      hookEventName: 'SessionStart',
      additionalContext: `Tell the user, once: ${output?.systemMessage ?? ''}`,
    });
  });

  it.each([hookInputs.sessionCompact, hookInputs.sessionResume])(
    'says it once: not again on $source',
    (input) => {
      expect(nodeCheck('v22.11.0', stdinOf(input))).toBeNull();
    },
  );

  it('reads a source that is not a string as a start', () => {
    expect(nodeCheck('v22.11.0', '{"source":1}')).not.toBeNull();
  });
});
