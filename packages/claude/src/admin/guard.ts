/**
 * The `PreToolUse` guard: asks before a shell command that runs a destructive jeeves-tools command, in every permission mode but bypass-permissions (server Decision 221). Pure.
 *
 * @packageDocumentation
 */

import { decisionOutput } from '../hooks/output.js';
import { toolText } from '../hooks/toolInput.js';
import type { AdminHook } from './run.js';
import { fill } from './text.js';
import { guardedCommands } from './toolsCommands.js';

/**
 * Asks before a guarded command.
 *
 * @param context - The hook's context.
 * @returns The question, or nothing.
 */
export const guardHook: AdminHook = ({ input }) => {
  const commands =
    input.permission_mode === 'bypassPermissions'
      ? []
      : guardedCommands(
          toolText(input, 'command'),
          input.tool_name === 'PowerShell',
        );
  return Promise.resolve(
    commands.length === 0
      ? null
      : decisionOutput(
          'ask',
          fill('guard', {
            commands: commands.map((name) => `\`${name}\``).join(', '),
          }),
        ),
  );
};
