/**
 * Reads a tool's answer, and a text field (`command`, `url`, `path`, `subagent_type`) or a flag (`dryRun`) of a tool call's input, whatever else the input holds. Pure.
 *
 * @packageDocumentation
 */

import type { HookInput } from './input.js';
import { parseJson } from './json.js';

/** A tool call, of a hook's input. */
export type ToolCall = Pick<HookInput, 'tool_name' | 'tool_input'>;

/**
 * A text field of the tool call's input.
 *
 * @param input - The hook input.
 * @param field - The field.
 * @returns Its text, or `''` when the input has no such text field.
 */
export const toolText = (input: ToolCall, field: string): string => {
  const value = toolField(input, field);
  return typeof value === 'string' ? value : '';
};

/**
 * Whether a flag of the tool call's input is `true`.
 *
 * @param input - The hook input.
 * @param field - The field (`dryRun`).
 * @returns `true` only for the boolean `true`.
 */
export const toolFlag = (input: ToolCall, field: string): boolean =>
  toolField(input, field) === true;

/**
 * A field of the tool call's input.
 *
 * @param input - The hook input.
 * @param field - The field.
 * @returns Its value, or `undefined` when the input isn't an object.
 */
export const toolField = (input: ToolCall, field: string): unknown => {
  const toolInput = input.tool_input;
  if (typeof toolInput !== 'object' || toolInput === null) return undefined;
  return (toolInput as Record<string, unknown>)[field];
};

/**
 * What a tool's answer may hold as JSON: a text, or the texts of its content,
 * with or without the MCP result around them.
 *
 * @param response - The answer, as Claude Code passes it.
 * @returns The values.
 */
export const valuesOf = (response: unknown): unknown[] => {
  if (typeof response === 'string') return [parseJson(response)];
  if (Array.isArray(response)) return response.flatMap(valuesOf);
  if (typeof response !== 'object' || response === null) return [];
  const { content, text } = response as { content?: unknown; text?: unknown };
  return [response, ...valuesOf(content), ...valuesOf(text)];
};
