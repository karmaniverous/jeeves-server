import { describe, expect, it } from 'vitest';

import { filled } from '../test/filled.js';
import { hookInputs } from '../test/hookInputs.js';
import { INSTANCE } from '../test/hookPlugin.js';
import { pathGuard, researcherGuard } from './guards.js';
import type { HookInput } from './input.js';
import { researcherType } from './searchFirst.js';
import { TEMPLATES } from './text.js';
import { type ToolNameContext, toolPrefixes } from './toolNames.js';

const { local: LOCAL } = toolPrefixes(INSTANCE.plugin);

const local: ToolNameContext = {
  plugin: INSTANCE.plugin,
  remote: false,
  ownNameSeen: false,
};
const name = INSTANCE.displayName;

const call = (
  tool_name: string,
  tool_input: unknown = {},
  extra: Partial<HookInput> = {},
): HookInput => ({
  ...hookInputs.preToolUseGrep,
  tool_name,
  tool_input,
  ...extra,
});

describe('pathGuard', () => {
  it.each([
    [
      'server_path_delete',
      { path: 'j/old', userConfirmed: true },
      filled(TEMPLATES.pathDelete, { path: 'j/old', name }),
    ],
    [
      'server_path_move',
      { path: 'j/a.md', destination: 'j/archive' },
      filled(TEMPLATES.pathMove, {
        path: 'j/a.md',
        name,
        destination: 'j/archive',
        rename: '',
      }),
    ],
    [
      'server_path_move',
      { path: 'j/a.md', destination: 'j/archive', name: 'b.md' },
      filled(TEMPLATES.pathMove, {
        path: 'j/a.md',
        name,
        destination: 'j/archive',
        rename: ' as `b.md`',
      }),
    ],
    [
      'server_path_rename',
      { path: 'j/a.md', name: 'b.md' },
      filled(TEMPLATES.pathRename, { path: 'j/a.md', name, newName: 'b.md' }),
    ],
  ])(
    'asks before %s %j',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Claude moves or renames files for everyone without the person being asked first.',
      },
    },
    (tool, input, reason) => {
      expect(
        pathGuard(call(`${LOCAL}${tool}`, input), INSTANCE, local),
      ).toEqual({
        decision: 'ask',
        reason,
      });
    },
  );
});

describe('researcherGuard', () => {
  it.each([
    ['its own read tool', `${LOCAL}server_search`, 'allow'],
    ['its own write tool', `${LOCAL}server_file_write`, 'deny'],
    [
      "another instance's read tool",
      `${toolPrefixes('jeeves-other').local}server_search`,
      'deny',
    ],
    ["another server's tool", 'mcp__mail__send', 'deny'],
  ])(
    'answers for %s',
    {
      meta: {
        harm: 'access',
        catches:
          "The researcher, which is read-only, changes files or uses the person's other connectors.",
      },
    },
    (_name, tool, decision) => {
      const input = call(tool, {}, { agent_type: researcherType(INSTANCE) });
      expect(researcherGuard(input, INSTANCE, local)?.decision).toBe(decision);
    },
  );
});
