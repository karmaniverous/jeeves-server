import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { HookEnv } from '../hooks/settings.js';
import { SESSION_ID } from '../test/hookInputs.js';
import {
  expansion,
  mcpCall,
  postBash,
  postSkill,
  preBash,
} from '../test/reviewInputs.js';
import { runReviewHook } from './run.js';
import { readReviewState } from './store.js';

const PR = 'https://github.com/o/r/pull/7';
let home: string;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'jeeves-review-home-'));
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

/**
 * Runs a hook in the temporary home.
 *
 * @param event - The event argument.
 * @param input - The hook input.
 * @param env - The environment.
 * @returns The output.
 */
const run = (event: string, input: object, env: HookEnv = {}) =>
  runReviewHook(event, { stdin: JSON.stringify(input), env, home });

/** Whether marking ready is denied now. */
const readyDenied = async (env: HookEnv = {}): Promise<boolean> =>
  (await run('pre-tool-use', preBash('gh pr ready 7'), env))?.hookSpecificOutput
    ?.permissionDecision === 'deny';

const statePath = () =>
  join(home, '.claude', 'jeeves', 'jeeves-skills', `${SESSION_ID}.json`);

describe('the PR review hooks', () => {
  it('remind Claude to run the skill on a draft pull request it opened, once', async () => {
    const opened = postBash('gh pr create --draft --fill', `${PR}\n`);
    const first = await run('post-tool-use', opened);
    const context = first?.hookSpecificOutput?.additionalContext ?? '';
    expect(context).toContain(PR);
    expect(context).toContain('`jeeves-pull-requests`');
    expect(context).not.toContain('back into a draft');
    expect(await run('post-tool-use', opened)).toBeNull();
  });

  it('tell Claude to turn a pull request opened ready back into a draft first', async () => {
    const output = await run(
      'post-tool-use',
      postBash('gh pr create --fill', `${PR}\n`),
    );
    expect(output?.hookSpecificOutput?.additionalContext).toContain(
      'back into a draft',
    );
  });

  it('never refuse opening a pull request', async () => {
    expect(
      await run('pre-tool-use', preBash('gh pr create --fill')),
    ).toBeNull();
  });

  it('refuse marking ready until the skill runs, then allow it', async () => {
    expect(await readyDenied()).toBe(true);
    await run('post-tool-use', postSkill('jeeves-skills:jeeves-pull-requests'));
    expect(await readyDenied()).toBe(false);
  });

  it('refuse again after a push, until the skill runs again', async () => {
    await run('post-tool-use', postSkill('jeeves-pull-requests'));
    await run('pre-tool-use', preBash('git push'));
    expect(await readyDenied()).toBe(true);
    await run(
      'user-prompt-expansion',
      expansion('jeeves-skills:jeeves-pull-requests'),
    );
    expect(await readyDenied()).toBe(false);
  });

  it('refuse a command that pushes before it marks ready', async () => {
    await run('post-tool-use', postSkill('jeeves-pull-requests'));
    const output = await run(
      'pre-tool-use',
      preBash('git push && gh pr ready 7'),
    );
    expect(output?.hookSpecificOutput?.permissionDecision).toBe('deny');
  });

  it('refuse a command that pushes and marks ready when the push could not be recorded', async () => {
    await run('post-tool-use', postSkill('jeeves-pull-requests'));
    await writeFile(statePath().replace(/\.json$/, '.lock'), '');
    const output = await run(
      'pre-tool-use',
      preBash('git push && gh pr ready 7'),
    );
    expect(output?.hookSpecificOutput?.permissionDecision).toBe('deny');
    expect((await readReviewState(statePath()))?.pushedAt).toBeNull();
  });

  it('count a GitHub MCP push and gate a GitHub MCP update', async () => {
    await run('post-tool-use', postSkill('jeeves-pull-requests'));
    await run(
      'pre-tool-use',
      mcpCall('PreToolUse', 'mcp__github__push_files', {}),
    );
    const output = await run(
      'pre-tool-use',
      mcpCall('PreToolUse', 'mcp__github__update_pull_request', {
        draft: false,
      }),
    );
    expect(output?.hookSpecificOutput?.permissionDecision).toBe('deny');
  });

  it('ignore another skill', async () => {
    await run('post-tool-use', postSkill('jeeves-skills:jeeves-specs'));
    await run('user-prompt-expansion', expansion('jeeves-skills:jeeves-specs'));
    expect(await readyDenied()).toBe(true);
    expect(await readReviewState(statePath())).toBeNull();
  });

  it('enforce the skill the variable names', async () => {
    const env = { JEEVES_PR_REVIEW_SKILL: 'my-review' };
    await run('post-tool-use', postSkill('jeeves-pull-requests'), env);
    expect(await readyDenied(env)).toBe(true);
    await run('post-tool-use', postSkill('p:my-review'), env);
    expect(await readyDenied(env)).toBe(false);
  });

  it('do nothing when the variable is empty', async () => {
    const env = { JEEVES_PR_REVIEW_SKILL: '' };
    expect(await readyDenied(env)).toBe(false);
    expect(
      await run('post-tool-use', postBash('gh pr create', PR), env),
    ).toBeNull();
  });

  it('fail open on bad input, an unknown event, an old Node or a broken state', async () => {
    expect(
      await runReviewHook('pre-tool-use', { stdin: 'x', env: {}, home }),
    ).toBeNull();
    expect(await run('stop', preBash('gh pr ready'))).toBeNull();
    expect(
      await runReviewHook('pre-tool-use', {
        stdin: JSON.stringify(preBash('gh pr ready')),
        env: {},
        home,
        nodeVersion: 'v22.0.0',
      }),
    ).toBeNull();
    await run('post-tool-use', postSkill('jeeves-pull-requests'));
    await writeFile(statePath(), 'not json');
    expect(await readyDenied()).toBe(false);
  });

  it('stay quiet on a create whose result names no pull request, or a call without a tool', async () => {
    expect(
      await run('post-tool-use', postBash('gh pr create --fill', 'error')),
    ).toBeNull();
    const noTool = { ...preBash('gh pr ready'), tool_name: undefined };
    expect(await run('pre-tool-use', noTool)).toBeNull();
    expect(await run('post-tool-use', noTool)).toBeNull();
  });

  it('sweep at session start without output', async () => {
    expect(
      await run('session-start', {
        ...preBash(''),
        hook_event_name: 'SessionStart',
      }),
    ).toBeNull();
  });
});
