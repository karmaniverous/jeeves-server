import { describe, expect, it } from 'vitest';

import { openedPullRequest, toolActions } from './actions.js';
import { NO_ACTIONS } from './shell.js';

describe('toolActions', () => {
  it('reads a shell command', () => {
    expect(toolActions('Bash', { command: 'gh pr ready 3' }).marksReady).toBe(
      true,
    );
    expect(toolActions('PowerShell', { command: 'git push' }).pushes).toBe(
      true,
    );
    expect(
      toolActions('PowerShell', { command: 'C:\\bin\\gh.exe pr ready 3' })
        .marksReady,
    ).toBe(true);
  });

  it('reads a shell call without a command as nothing', () => {
    expect(toolActions('Bash', { description: 'x' })).toEqual(NO_ACTIONS);
  });

  it.each([
    [{ title: 't', draft: true }, false],
    [{ title: 't', draft: false }, true],
    [{ title: 't' }, true],
  ])('reads a GitHub MCP create %j (ready: %s)', (input, ready) => {
    expect(
      toolActions('mcp__github__create_pull_request', input),
    ).toMatchObject({ creates: true, createsReady: ready });
  });

  it.each([
    [{ pullNumber: 3, draft: false }, true],
    [{ pullNumber: 3, draft: true }, false],
    [{ pullNumber: 3, title: 't' }, false],
  ])('reads a GitHub MCP update %j (ready: %s)', (input, ready) => {
    expect(
      toolActions('mcp__plugin_gh_github__update_pull_request', input)
        .marksReady,
    ).toBe(ready);
  });

  it.each([
    'mcp__github__push_files',
    'mcp__github__create_or_update_file',
    'mcp__github__delete_file',
  ])('reads %s as a push', (tool) => {
    expect(toolActions(tool, {}).pushes).toBe(true);
  });

  it.each(['Read', 'mcp__github__get_pull_request', 'create_pull_request'])(
    'reads %s as nothing',
    (tool) => {
      expect(toolActions(tool, { draft: false })).toEqual(NO_ACTIONS);
    },
  );
});

describe('openedPullRequest', () => {
  it('finds the page gh pr create prints', () => {
    expect(
      openedPullRequest({ stdout: 'https://github.com/o/r/pull/7\n' }),
    ).toBe('https://github.com/o/r/pull/7');
  });

  it('finds html_url in a REST answer, not the API url before it', () => {
    const answer = JSON.stringify({
      url: 'https://api.github.com/repos/o/r/pulls/8',
      html_url: 'https://github.com/o/r/pull/8',
    });
    expect(openedPullRequest({ stdout: answer })).toBe(
      'https://github.com/o/r/pull/8',
    );
  });

  it('reads a string result', () => {
    expect(openedPullRequest('see https://github.com/o.x/r-y/pull/9')).toBe(
      'https://github.com/o.x/r-y/pull/9',
    );
  });

  it('answers null when the result names no pull request', () => {
    expect(openedPullRequest({ stdout: 'error' })).toBeNull();
    expect(openedPullRequest(undefined)).toBeNull();
  });
});
