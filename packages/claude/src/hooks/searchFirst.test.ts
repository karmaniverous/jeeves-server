import { describe, expect, it } from 'vitest';

import { hookInputs } from '../test/hookInputs.js';
import { INSTANCE } from '../test/hookPlugin.js';
import type { HookInput } from './input.js';
import {
  markSearched,
  MAX_REMINDERS,
  reminderGroup,
  researcherType,
  takeReminder,
} from './searchFirst.js';
import { newState } from './state/store.js';

const call = (tool_name: string, tool_input: unknown = {}): HookInput => ({
  ...hookInputs.preToolUseGrep,
  tool_name,
  tool_input,
});

const fresh = () =>
  newState(
    { sessionId: 's', cwd: '/w', decideShare: () => false },
    '2026-12-15T01:00:00.000Z',
  );

describe('researcherType', () => {
  it("is the plugin's own researcher agent", () => {
    expect(researcherType(INSTANCE)).toBe('jeeves-example-com:researcher');
  });
});

describe('reminderGroup', () => {
  it.each([
    [call('Grep'), 'filesystem'],
    [call('Glob'), 'filesystem'],
    [call('Bash', { command: 'rg -n spec docs' }), 'filesystem'],
    [call('Bash', { command: 'cd docs && find . -name "*.md"' }), 'filesystem'],
    [call('Bash', { command: 'ls | grep spec' }), 'filesystem'],
    [call('Bash', { command: '/usr/bin/grep -r spec .' }), 'filesystem'],
    [call('Bash', { command: 'ps aux | grep node' }), 'filesystem'],
    [call('Bash', { command: 'npm run lint' }), null],
    [call('Bash', { command: 'git grep-ish' }), null],
    [call('WebSearch', { query: 'jeeves' }), 'web'],
    [call('WebFetch', { url: 'https://example.org/a' }), 'web'],
    [
      call('WebFetch', { url: 'https://jeeves.example.com/browse/j/a.md' }),
      null,
    ],
    [call('Agent', { subagent_type: 'Explore' }), 'web'],
    [call('Agent', { subagent_type: 'jeeves-example-com:researcher' }), null],
    [call('Read', { file_path: '/w/a.md' }), null],
    [{ ...hookInputs.preToolUseGrep, tool_name: undefined }, null],
  ])('%#: %j', (input, group) => {
    expect(reminderGroup(input, INSTANCE)).toBe(group);
  });
});

describe('takeReminder', () => {
  it('counts each group up to its limit', () => {
    let state = fresh();
    for (let i = 1; i <= MAX_REMINDERS; i++) {
      const next = takeReminder(state, 'web');
      expect(next?.reminders.web.count).toBe(i);
      state = next ?? state;
    }
    expect(takeReminder(state, 'web')).toBeNull();
    expect(takeReminder(state, 'filesystem')?.reminders.filesystem.count).toBe(
      1,
    );
  });

  it('gives no more once a search answered the group', () => {
    const state = markSearched(takeReminder(fresh(), 'web') ?? fresh());
    expect(takeReminder(state, 'web')).toBeNull();
  });
});

describe('markSearched', () => {
  it('marks the session searched and answers only the groups reminded', () => {
    const state = markSearched(takeReminder(fresh(), 'filesystem') ?? fresh());
    expect(state.searched).toBe(true);
    expect(state.reminders).toEqual({
      filesystem: { count: 1, answered: true },
      web: { count: 0, answered: false },
    });
  });
});
