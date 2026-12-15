import { describe, expect, it } from 'vitest';

import { hookInputs, stdinOf } from '../test/hookInputs.js';
import { parseHookInput } from './input.js';

describe('parseHookInput', () => {
  it.each(Object.entries(hookInputs))(
    'reads the recorded %s input',
    (_, input) => {
      const parsed = parseHookInput(stdinOf(input));
      expect(parsed).toMatchObject({
        session_id: input.session_id,
        cwd: input.cwd,
        hook_event_name: input.hook_event_name,
      });
    },
  );

  it('keeps the fields it reads, and passes others through', () => {
    const parsed = parseHookInput(stdinOf(hookInputs.preToolUseMcp));
    expect(parsed?.mcp_server).toEqual({
      name: 'plugin:jeeves-example-com:jeeves-example-com',
      source: 'plugin',
    });
    expect(parsed?.tool_use_id).toBe('toolu_01BBBBBBBBBBBBBBBBBBBBBB');
    expect(parseHookInput(stdinOf(hookInputs.subagentStart))).toMatchObject({
      agent_id: 'a1b2c3d4e5f6a7b8c',
      agent_type: 'Explore',
    });
  });

  it.each([
    ['text that is not JSON', 'not json'],
    [
      'a session id that could name a path',
      stdinOf(hookInputs.stop, { session_id: '../x' }),
    ],
    ['an empty session id', stdinOf(hookInputs.stop, { session_id: '' })],
    ['no cwd', stdinOf(hookInputs.stop, { cwd: undefined })],
    ['no event name', stdinOf(hookInputs.stop, { hook_event_name: '' })],
    ['a JSON array', '[]'],
  ])('refuses %s', (_, text) => {
    expect(parseHookInput(text)).toBeNull();
  });
});
