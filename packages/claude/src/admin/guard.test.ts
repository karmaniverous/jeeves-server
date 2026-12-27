import { describe, expect, it } from 'vitest';

import { filled } from '../test/filled.js';
import { stdinOf } from '../test/hookInputs.js';
import { preBash } from '../test/reviewInputs.js';
import { runAdminHook } from './run.js';
import { ADMIN_TEMPLATES } from './text.js';

/** The hook's answer to a command. */
const guard = (command: string, changes: Record<string, unknown> = {}) =>
  runAdminHook('pre-tool-use', {
    stdin: stdinOf(preBash(command), changes),
    env: {},
    hooksDir: '/none',
  });

describe('the guard', () => {
  it.each(['default', 'plan', 'acceptEdits', 'auto', 'dontAsk', undefined])(
    'asks in %s mode',
    async (mode) => {
      const output = await guard('jeeves-tools instance acme destroy', {
        permission_mode: mode,
      });
      expect(output).toEqual({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'ask',
          permissionDecisionReason: filled(ADMIN_TEMPLATES.guard, {
            commands: '`destroy`',
          }),
        },
      });
    },
  );

  it('asks nothing in bypass-permissions mode', async () => {
    expect(
      await guard('jeeves-tools instance acme destroy', {
        permission_mode: 'bypassPermissions',
      }),
    ).toBeNull();
  });

  it('names each command once', async () => {
    const output = await guard(
      'jeeves-tools move a b; jeeves-tools move c d; jeeves-tools fleet init',
    );
    expect(output?.hookSpecificOutput?.permissionDecisionReason).toBe(
      filled(ADMIN_TEMPLATES.guard, { commands: '`move`, `fleet init`' }),
    );
  });

  it('reads a PowerShell command as one', async () => {
    // A backtick at a line's end continues it there; Bash reads it otherwise.
    const command = "& 'C:\\npm\\jeeves-tools.cmd' instance acme `\n  destroy";
    expect(await guard(command, { tool_name: 'PowerShell' })).not.toBeNull();
  });

  it('passes other commands, and input without one', async () => {
    expect(await guard('jeeves-tools instance acme status')).toBeNull();
    expect(await guard('', { tool_input: null })).toBeNull();
  });
});
