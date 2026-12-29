import { describe, expect, it } from 'vitest';

import { hookEntries } from './test/hooksFile.js';

/*
 * Every hook starts the launcher, which finds a Node new enough for the hook's
 * own script (server Decision 234).
 *
 * How Claude Code launches the hooks decides whether a machine without the
 * runtime they need still works (Claude plugin spec §4.6, Decision 76). A
 * shell-form hook runs in Git Bash on Windows, or in PowerShell without it,
 * where a failed PreToolUse hook with no onFailure blocks the call: on a
 * machine with no Node, every call the hook matches. So every hook starts
 * `node` itself (exec form: no shell on any platform) and sets onFailure
 * "continue", so a blocking hook that can't start, crashes or times out lets
 * the action go ahead. On async hooks the field has no effect (they never
 * block); it is set there too, so the rule is one rule.
 */

describe.each(['instance', 'jeeves-skills', 'jeeves-admin'])(
  "%s's hooks.json",
  (plugin) => {
    it(
      'lets the action go ahead when a hook fails',
      {
        meta: {
          harm: 'outage',
          catches:
            'A hook that fails blocks everything the person does in Claude.',
        },
      },
      async () => {
        for (const entry of await hookEntries(plugin))
          expect(entry.onFailure).toBe('continue');
      },
    );
  },
);
