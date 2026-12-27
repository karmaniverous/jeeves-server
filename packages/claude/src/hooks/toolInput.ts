/**
 * Reads a text field (`command`, `url`, `path`, `subagent_type`) or a flag (`dryRun`) of a tool call's input, whatever else the input holds. Pure.
 *
 * @packageDocumentation
 */

import type { HookInput } from './input.js';

/**
 * A text field of the tool call's input.
 *
 * @param input - The hook input.
 * @param field - The field.
 * @returns Its text, or `''` when the input has no such text field.
 */
export const toolText = (input: HookInput, field: string): string => {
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
export const toolFlag = (input: HookInput, field: string): boolean =>
  toolField(input, field) === true;

/**
 * A field of the tool call's input.
 *
 * @param input - The hook input.
 * @param field - The field.
 * @returns Its value, or `undefined` when the input isn't an object.
 */
export const toolField = (input: HookInput, field: string): unknown => {
  const toolInput = input.tool_input;
  if (typeof toolInput !== 'object' || toolInput === null) return undefined;
  return (toolInput as Record<string, unknown>)[field];
};
