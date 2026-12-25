import { describe, expect, it } from 'vitest';

import { hookEntries } from './test/hooksFile.js';

/*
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
    it('starts node with no shell', async () => {
      const entries = await hookEntries(plugin);
      expect(entries.length).toBeGreaterThan(0);
      for (const entry of entries) {
        expect(entry.command).toBe('node');
        expect(entry.shell).toBeUndefined();
        expect(entry.args?.[0]).toMatch(
          /^\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/[\w-]+\.mjs$/,
        );
      }
    });

    it('lets the action go ahead when a hook fails', async () => {
      for (const entry of await hookEntries(plugin))
        expect(entry.onFailure).toBe('continue');
    });

    it('bounds every hook by a timeout', async () => {
      for (const entry of await hookEntries(plugin))
        expect(entry.timeout).toBeGreaterThan(0);
    });
  },
);
