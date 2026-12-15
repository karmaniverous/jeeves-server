/**
 * Hook inputs as Claude Code 2.1.347 writes them, recorded from a `claude -p --plugin-dir` session with a plugin that saved each hook's stdin, with ids, paths and long texts replaced; the MCP fields follow the 2026-12-13 local spike records (`mcp_server: { name: "plugin:<plugin>:<server>", source: "plugin" }`). Test support only.
 *
 * @packageDocumentation
 */

/** The recorded session's id, replaced. */
export const SESSION_ID = '0f1e2d3c-4b5a-4968-8776-655443322110';

/** A subagent's id, replaced. */
export const AGENT_ID = 'a1b2c3d4e5f6a7b8c';

const common = {
  session_id: SESSION_ID,
  transcript_path: `/home/ann/.claude/projects/-home-ann-work/${SESSION_ID}.jsonl`,
  cwd: '/home/ann/work',
};

const inTurn = {
  ...common,
  prompt_id: '11111111-2222-4333-8444-555555555555',
  permission_mode: 'default',
};

const toolCall = {
  ...inTurn,
  effort: { level: 'medium' },
  model: 'claude-model',
  context_window: { context_window_size: 1000000 },
};

const inSubagent = { agent_id: AGENT_ID, agent_type: 'Explore' };

/** Recorded hook inputs, by event and case. */
export const hookInputs = {
  sessionStart: {
    ...common,
    hook_event_name: 'SessionStart',
    source: 'startup',
  },
  sessionCompact: {
    ...common,
    hook_event_name: 'SessionStart',
    source: 'compact',
  },
  sessionResume: {
    ...common,
    hook_event_name: 'SessionStart',
    source: 'resume',
  },
  userPromptSubmit: {
    ...inTurn,
    hook_event_name: 'UserPromptSubmit',
    prompt: 'Search for the spec, then summarise it.',
  },
  preToolUseGrep: {
    ...toolCall,
    hook_event_name: 'PreToolUse',
    tool_name: 'Grep',
    tool_input: { pattern: 'name' },
    tool_use_id: 'toolu_01AAAAAAAAAAAAAAAAAAAAAA',
  },
  preToolUseMcp: {
    ...toolCall,
    hook_event_name: 'PreToolUse',
    tool_name:
      'mcp__plugin_jeeves-example-com_jeeves-example-com__server_search',
    tool_input: { query: 'release plan' },
    tool_use_id: 'toolu_01BBBBBBBBBBBBBBBBBBBBBB',
    mcp_server: {
      name: 'plugin:jeeves-example-com:jeeves-example-com',
      source: 'plugin',
    },
  },
  postToolUseMcp: {
    ...toolCall,
    hook_event_name: 'PostToolUse',
    tool_name:
      'mcp__plugin_jeeves-example-com_jeeves-example-com__server_search',
    tool_input: { query: 'release plan' },
    tool_response: { content: [{ type: 'text', text: '{"files":[]}' }] },
    tool_use_id: 'toolu_01BBBBBBBBBBBBBBBBBBBBBB',
    duration_ms: 120,
    mcp_server: {
      name: 'plugin:jeeves-example-com:jeeves-example-com',
      source: 'plugin',
    },
  },
  preToolUseAgent: {
    ...toolCall,
    hook_event_name: 'PreToolUse',
    tool_name: 'Agent',
    tool_input: {
      description: 'List files in directory',
      prompt: 'List all files here.',
      subagent_type: 'Explore',
    },
    tool_use_id: 'toolu_01CCCCCCCCCCCCCCCCCCCCCC',
  },
  subagentStart: {
    ...common,
    prompt_id: inTurn.prompt_id,
    ...inSubagent,
    hook_event_name: 'SubagentStart',
  },
  preToolUseInSubagent: {
    ...toolCall,
    ...inSubagent,
    hook_event_name: 'PreToolUse',
    tool_name: 'Bash',
    tool_input: {
      command: 'find /home/ann/work -type f',
      description: 'List files',
    },
    tool_use_id: 'toolu_01DDDDDDDDDDDDDDDDDDDDDD',
  },
  subagentStop: {
    ...toolCall,
    ...inSubagent,
    hook_event_name: 'SubagentStop',
    stop_hook_active: false,
    agent_transcript_path: `/home/ann/.claude/projects/-home-ann-work/${SESSION_ID}/subagents/agent-${AGENT_ID}.jsonl`,
    last_assistant_message: 'There are 3 files.',
    background_tasks: [],
    session_crons: [],
  },
  stop: {
    ...toolCall,
    hook_event_name: 'Stop',
    stop_hook_active: false,
    last_assistant_message: 'OK.',
    background_tasks: [],
    session_crons: [],
  },
  sessionEnd: {
    ...common,
    prompt_id: inTurn.prompt_id,
    hook_event_name: 'SessionEnd',
    reason: 'other',
  },
} as const;

/**
 * A recorded input as the text a hook reads on stdin.
 *
 * @param input - The input.
 * @param changes - Fields to change.
 * @returns Its JSON.
 */
export const stdinOf = (
  input: object,
  changes: Record<string, unknown> = {},
): string => JSON.stringify({ ...input, ...changes });
