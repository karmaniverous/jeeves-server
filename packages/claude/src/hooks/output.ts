/**
 * What a hook writes on stdout: `additionalContext` for Claude and a `systemMessage` for the user, each kept within Claude Code's 10,000-character cap. Pure; no I/O.
 *
 * @packageDocumentation
 */

/** Claude Code's cap on one hook output's text. */
export const MAX_HOOK_TEXT = 10_000;

/**
 * Text within the cap, cut with an ellipsis when longer.
 *
 * @param text - The text.
 * @returns At most {@link MAX_HOOK_TEXT} characters.
 */
export const clipText = (text: string): string =>
  text.length <= MAX_HOOK_TEXT ? text : `${text.slice(0, MAX_HOOK_TEXT - 1)}…`;

/** A hook's JSON output, as far as the plugin's hooks write it. */
export interface HookOutput {
  /** Shown to the user. */
  systemMessage?: string;
  /** `Stop`: keeps Claude from ending its turn. */
  decision?: 'block';
  /** `Stop`: what Claude has to do first. */
  reason?: string;
  hookSpecificOutput?: {
    hookEventName: string;
    /** Added to Claude's context. */
    additionalContext?: string;
    /** `PreToolUse`: allow, deny or ask about the call. */
    permissionDecision?: PermissionDecision;
    /** Why, for Claude (deny) or the user (ask). */
    permissionDecisionReason?: string;
    /** `PostToolUse`: what Claude sees in place of the tool's answer. */
    updatedToolOutput?: unknown;
  };
}

/** A `PreToolUse` decision. */
export type PermissionDecision = 'allow' | 'deny' | 'ask';

/**
 * An output that adds context for Claude and, optionally, a message for the
 * user.
 *
 * @param hookEventName - The event it answers.
 * @param additionalContext - The context.
 * @param systemMessage - The user's message.
 * @returns The output, its texts clipped.
 */
export const contextOutput = (
  hookEventName: string,
  additionalContext: string,
  systemMessage?: string,
): HookOutput => ({
  ...(systemMessage === undefined
    ? {}
    : { systemMessage: clipText(systemMessage) }),
  hookSpecificOutput: {
    hookEventName,
    additionalContext: clipText(additionalContext),
  },
});

/**
 * A `PreToolUse` output that decides the call.
 *
 * @param permissionDecision - Allow, deny or ask.
 * @param reason - Why; none for an allow.
 * @returns The output, its reason clipped.
 */
export const decisionOutput = (
  permissionDecision: PermissionDecision,
  reason?: string,
): HookOutput => ({
  hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    permissionDecision,
    ...(reason === undefined
      ? {}
      : { permissionDecisionReason: clipText(reason) }),
  },
});

/**
 * A `Stop` output that keeps Claude from ending its turn.
 *
 * @param reason - What it has to do first.
 * @returns The output, its reason clipped.
 */
export const holdOutput = (reason: string): HookOutput => ({
  decision: 'block',
  reason: clipText(reason),
});
