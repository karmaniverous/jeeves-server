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
    {
      meta: {
        harm: 'data-loss',
        catches: "Claude destroys a client's instance without asking first.",
      },
    },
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
});
