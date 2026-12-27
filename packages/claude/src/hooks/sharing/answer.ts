/**
 * Reads what `server_sharing` answered Claude, from a `PostToolUse` hook's input (server spec 3.23, Design 16). Pure.
 *
 * @packageDocumentation
 */

import {
  SHARING_TOOL,
  type SharingAnswer,
  sharingAnswerSchema,
} from '../../contracts/sharing.js';
import type { HookInput } from '../input.js';
import { parseJson } from '../json.js';
import { toolText } from '../toolInput.js';
import { endAnchored } from '../toolNames.js';

/** `server_sharing`, on whichever connector. */
const SHARING = endAnchored(SHARING_TOOL);

/**
 * Whether a call is one of `server_sharing`, on whichever connector.
 *
 * @param input - The hook input.
 * @returns Whether it is.
 */
export const isSharingCall = (input: HookInput): boolean =>
  SHARING.test(input.tool_name ?? '');

/**
 * What a tool's answer may hold as JSON: a text, or the texts of its content,
 * with or without the MCP result around them.
 *
 * @param response - The answer, as Claude Code passes it.
 * @returns The values.
 */
const valuesOf = (response: unknown): unknown[] => {
  if (typeof response === 'string') return [parseJson(response)];
  if (Array.isArray(response)) return response.flatMap(valuesOf);
  if (typeof response !== 'object' || response === null) return [];
  const { content, text } = response as { content?: unknown; text?: unknown };
  return [response, ...valuesOf(content), ...valuesOf(text)];
};

/**
 * What an instance answered about this session.
 *
 * @param input - The hook input.
 * @param publicUrl - The instance's address: an answer is its own by it,
 *   whatever the connector is called.
 * @returns The answer; `null` for another instance's, another session's, a
 *   failed call, or anything else.
 */
export const answerOf = (
  input: HookInput,
  publicUrl: string,
): SharingAnswer | null => {
  if (!isSharingCall(input) || toolText(input, 'session') !== input.session_id)
    return null;
  for (const value of valuesOf(input.tool_response)) {
    const answer = sharingAnswerSchema.safeParse(value);
    if (answer.success && answer.data.publicUrl === publicUrl)
      return answer.data;
  }
  return null;
};
