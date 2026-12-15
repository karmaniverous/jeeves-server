/**
 * Reads one text field of a tool call's input (`command`, `url`, `path`, `subagent_type`), whatever else the input holds. Pure.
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
  const toolInput = input.tool_input;
  if (typeof toolInput !== 'object' || toolInput === null) return '';
  const value: unknown = (toolInput as Record<string, unknown>)[field];
  return typeof value === 'string' ? value : '';
};
