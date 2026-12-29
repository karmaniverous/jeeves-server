import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { HookEnv } from '../hooks/settings.js';
import { expansion, postSkill, preBash } from '../test/reviewInputs.js';
import { runReviewHook } from './run.js';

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

describe('the PR review hooks', () => {
  it(
    'refuse marking ready until the skill runs, then allow it',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'The review gate lets a pull request be marked ready although the review never ran.',
      },
    },
    async () => {
      expect(await readyDenied()).toBe(true);
      await run(
        'post-tool-use',
        postSkill('jeeves-skills:jeeves-pull-requests'),
      );
      expect(await readyDenied()).toBe(false);
    },
  );

  it(
    'refuse again after a push, until the skill runs again',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'Commits pushed after the review are marked ready without one.',
      },
    },
    async () => {
      await run('post-tool-use', postSkill('jeeves-pull-requests'));
      await run('pre-tool-use', preBash('git push'));
      expect(await readyDenied()).toBe(true);
      await run(
        'user-prompt-expansion',
        expansion('jeeves-skills:jeeves-pull-requests'),
      );
      expect(await readyDenied()).toBe(false);
    },
  );
});
