/**
 * PR review hook inputs as Claude Code 2.1.347 writes them, recorded 2026-12-15 from `claude -p --plugin-dir` sessions with a plugin that saved each hook's stdin; ids and paths replaced, the model fields left out. Test support only.
 *
 * @packageDocumentation
 */

import { SESSION_ID } from './hookInputs.js';

const common = {
  session_id: SESSION_ID,
  transcript_path: `/home/ann/.claude/projects/-home-ann-work/${SESSION_ID}.jsonl`,
  cwd: '/home/ann/work',
  prompt_id: '11111111-2222-4333-8444-555555555555',
  permission_mode: 'default',
};

/**
 * `PostToolUse` after `Bash`.
 *
 * @param command - The command.
 * @param stdout - What it printed.
 * @returns The input.
 */
export const postBash = (command: string, stdout = ''): object => ({
  ...common,
  hook_event_name: 'PostToolUse',
  tool_name: 'Bash',
  tool_input: { command, description: 'Run it' },
  tool_response: {
    stdout,
    stderr: '',
    interrupted: false,
    isImage: false,
    noOutputExpected: false,
  },
  tool_use_id: 'toolu_0167PXUJaywTbUVpCbhUNA7q',
  duration_ms: 21,
});

/**
 * `PreToolUse` before `Bash`.
 *
 * @param command - The command.
 * @returns The input.
 */
export const preBash = (command: string): object => ({
  ...common,
  hook_event_name: 'PreToolUse',
  tool_name: 'Bash',
  tool_input: { command, description: 'Run it' },
  tool_use_id: 'toolu_0167PXUJaywTbUVpCbhUNA7q',
});

/**
 * `PostToolUse` after the `Skill` tool ran a skill.
 *
 * @param skill - The skill, as Claude named it (`plugin:name`).
 * @returns The input.
 */
export const postSkill = (skill: string): object => ({
  ...common,
  hook_event_name: 'PostToolUse',
  tool_name: 'Skill',
  tool_input: { skill },
  tool_response: { success: true, commandName: skill },
  tool_use_id: 'toolu_014Z4wbjxGrBRJ8tnZ7zDryV',
  duration_ms: 4,
});

/**
 * `UserPromptExpansion` for a typed `/<skill>`.
 *
 * @param commandName - The command (`plugin:name`).
 * @returns The input.
 */
export const expansion = (commandName: string): object => ({
  ...common,
  hook_event_name: 'UserPromptExpansion',
  expansion_type: 'slash_command',
  command_name: commandName,
  command_args: '',
  command_source: 'plugin',
  prompt: `/${commandName}`,
});

/**
 * A GitHub MCP tool's hook input.
 *
 * @param event - `PreToolUse` or `PostToolUse`.
 * @param tool - The tool's full name.
 * @param toolInput - Its input.
 * @param toolResponse - Its result, after the call.
 * @returns The input.
 */
export const mcpCall = (
  event: 'PreToolUse' | 'PostToolUse',
  tool: string,
  toolInput: object,
  toolResponse?: unknown,
): object => ({
  ...common,
  hook_event_name: event,
  tool_name: tool,
  tool_input: toolInput,
  ...(toolResponse === undefined ? {} : { tool_response: toolResponse }),
  mcp_server: { name: 'github', source: 'claudeai' },
});
