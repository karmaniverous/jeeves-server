/**
 * The hook input Claude Code writes on a hook's stdin: the fields the plugin's hooks read, checked loosely so that a field Claude Code adds never breaks a hook. Pure; no I/O.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { parseJson } from './json.js';

/**
 * A session id the hooks use as a file name: letters, digits, `_` and `-`
 * only, so that no input can name a path outside the state folder.
 */
const sessionIdSchema = z.string().regex(/^[\w-]{1,128}$/);

/**
 * The hook input: the common fields, and those of the events the hooks
 * handle. Unknown fields pass through.
 */
export const hookInputSchema = z.looseObject({
  session_id: sessionIdSchema,
  transcript_path: z.string().optional(),
  cwd: z.string().min(1),
  hook_event_name: z.string().min(1),
  /** `default`, `plan`, `acceptEdits`, `auto`, `dontAsk` or `bypassPermissions`. */
  permission_mode: z.string().optional(),
  /** `SessionStart`: `startup`, `resume`, `clear`, `compact` or `fork`. */
  source: z.string().optional(),
  /** Present inside a subagent. */
  agent_id: z.string().optional(),
  /** Inside a subagent; empty for Claude Code's internal agents. */
  agent_type: z.string().optional(),
  /** `UserPromptSubmit`: what was submitted (a person, or a subagent's hand-back). */
  prompt: z.string().optional(),
  tool_name: z.string().optional(),
  tool_input: z.unknown().optional(),
  /** The tool call's id. */
  tool_use_id: z.string().optional(),
  /** `PostToolUse`: what the tool answered. */
  tool_response: z.unknown().optional(),
  /** The turn's prompt; the same at every `Stop` of one turn. */
  prompt_id: z.string().optional(),
  /** `Stop`: a hook already kept Claude from ending this turn. */
  stop_hook_active: z.boolean().optional(),
  /** `Stop`: what Claude said last; absent in a claude.ai project. */
  last_assistant_message: z.string().optional(),
  /** `PreToolUse` and `PostToolUse` for an MCP tool. */
  mcp_server: z
    .looseObject({
      name: z.string().optional(),
      source: z.string().optional(),
    })
    .optional(),
});

/** The hook input. */
export type HookInput = z.infer<typeof hookInputSchema>;

/**
 * The hook input from stdin's text.
 *
 * @param text - What the hook read on stdin.
 * @returns The input, or `null` when it isn't JSON of this shape.
 */
export const parseHookInput = (text: string): HookInput | null => {
  const parsed = hookInputSchema.safeParse(parseJson(text));
  return parsed.success ? parsed.data : null;
};
