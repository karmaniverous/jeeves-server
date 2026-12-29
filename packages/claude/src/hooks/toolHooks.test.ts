import { afterEach, describe, expect, it } from 'vitest';

import { filled } from '../test/filled.js';
import { hookInputs, stdinOf } from '../test/hookInputs.js';
import {
  hookRun,
  INSTANCE,
  type TempPlugin,
  tempPlugin,
} from '../test/hookPlugin.js';
import type { HookRun } from './context.js';
import { runHook } from './run.js';
import { TEMPLATES } from './text.js';
import { toolPrefixes } from './toolNames.js';

const { local: LOCAL } = toolPrefixes(INSTANCE.plugin);

let plugin: TempPlugin | undefined;
afterEach(async () => {
  await plugin?.remove();
  plugin = undefined;
});

const run = async (
  event: string,
  input: object,
  changes: Record<string, unknown> = {},
  overrides: Partial<HookRun> = {},
) => {
  plugin ??= await tempPlugin();
  return runHook(event, hookRun(plugin, stdinOf(input, changes), overrides));
};

const pre = (changes: Record<string, unknown>, overrides?: Partial<HookRun>) =>
  run('pre-tool-use', hookInputs.preToolUseGrep, changes, overrides);

describe('the PreToolUse hook', () => {
  it(
    'asks before a delete, naming the path',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The hook that asks before a delete is no longer reached, so Claude deletes files without asking.',
      },
    },
    async () => {
      const output = await pre({
        tool_name: `${LOCAL}server_path_delete`,
        tool_input: { path: 'j/old' },
      });
      expect(output?.hookSpecificOutput).toEqual({
        hookEventName: 'PreToolUse',
        permissionDecision: 'ask',
        permissionDecisionReason: filled(TEMPLATES.pathDelete, {
          path: 'j/old',
          name: INSTANCE.displayName,
        }),
      });
    },
  );

  it(
    "limits the researcher to the instance's read tools",
    {
      meta: {
        harm: 'access',
        catches:
          'The research subagent, which is meant to be read-only, can change files on the instance.',
      },
    },
    async () => {
      const researcher = {
        agent_id: 'a1',
        agent_type: `${INSTANCE.plugin}:researcher`,
      };
      const allowed = await pre({
        ...researcher,
        tool_name: `${LOCAL}server_search`,
      });
      expect(allowed?.hookSpecificOutput?.permissionDecision).toBe('allow');
      const denied = await pre({
        ...researcher,
        tool_name: `${LOCAL}server_file_write`,
      });
      expect(denied?.hookSpecificOutput?.permissionDecision).toBe('deny');
    },
  );
});
