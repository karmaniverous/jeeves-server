/**
 * Rows of the shape Claude Code logs, made from what a hook sees in a claude.ai project (server spec 3.23, Designs 3 and 16): a prompt with the envelope it came in, and what Claude says through a tool, as text. Pure.
 *
 * @packageDocumentation
 */

import { createHash } from 'node:crypto';

import { z } from 'zod';

import type { HookInput } from '../input.js';
import { type ToolCall, toolField, toolText } from '../toolInput.js';

/** A choice, as the cards' tools take it. */
const choiceSchema = z.looseObject({
  label: z.string(),
  consequence: z.string().optional(),
  description: z.string().optional(),
});

/**
 * Who a prompt is from, as Claude Code marks it, by the envelope claude.ai
 * puts around it: a person, or something else that woke Claude, such as another
 * Claude's message. A prompt without a known envelope says nothing.
 *
 * @param prompt - The prompt.
 * @returns The origin, or `undefined`.
 */
export const originOf = (
  prompt: string,
): { kind: 'human' | 'task-notification' } | undefined => {
  const messages = prompt.match(/<message\b[^>]*>/g) ?? [];
  const trigger = messages.find((tag) => tag.includes('trigger="true"'));
  if (trigger !== undefined && /\bfrom="human"/.test(trigger))
    return { kind: 'human' };
  return trigger !== undefined || /<(?:wake\b|relay from=)/.test(prompt)
    ? { kind: 'task-notification' }
    : undefined;
};

/** One choice of a card, on a line of its own. */
const choiceLine = (choice: unknown): string => {
  const read = choiceSchema.safeParse(choice);
  if (!read.success) return `- ${JSON.stringify(choice)}`;
  const { label, consequence, description } = read.data;
  return `- ${[label, consequence ?? description].filter(Boolean).join(': ')}`;
};

/** A card with choices, as text. */
const cardText = (input: ToolCall): string => {
  const options = toolField(input, 'options');
  return [
    toolText(input, 'question'),
    ...(Array.isArray(options) ? options.map(choiceLine) : []),
  ].join('\n');
};

/** What Claude says with a tool, by the end of the tool's name. */
const SPOKEN: Readonly<Record<string, (input: ToolCall) => string>> = {
  post_message: (input) => toolText(input, 'text'),
  edit_message: (input) => toolText(input, 'text'),
  ask_decision: cardText,
  request_decision: cardText,
  post_widget: () => '',
  start_thread: (input) =>
    [toolText(input, 'title'), toolText(input, 'instructions')]
      .filter((part) => part !== '')
      .join('\n\n'),
};

/**
 * What Claude said with a tool call.
 *
 * @param input - The hook input.
 * @returns The text, or `null` for any other tool. A call in another form than
 *   known is given as it is.
 */
const spokenText = (input: ToolCall): string | null => {
  const name = /^.*__([a-z_]+)$/.exec(input.tool_name ?? '')?.[1] ?? '';
  if (!Object.hasOwn(SPOKEN, name)) return null;
  const text = SPOKEN[name](input);
  return text.trim() === '' ? JSON.stringify(input.tool_input ?? {}) : text;
};

/**
 * The same for a call as a log has it.
 *
 * @param name - The tool's name.
 * @param input - The call's input.
 * @returns The text, or `null` for any other tool.
 */
export const spokenWith = (name: string, input: unknown): string | null =>
  spokenText({ tool_name: name, tool_input: input });

/**
 * An id made from others, the same each time: the instance files a row once by
 * it, however often it arrives.
 *
 * @param parts - The ids.
 * @returns A UUID (version 8, for ids of one's own making).
 */
const uuidOf = (...parts: readonly string[]): string => {
  const hex = createHash('sha256').update(parts.join('\n')).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
};

/**
 * The row for what a hook sees.
 *
 * @param input - The hook input: a prompt, or a tool call that was made.
 * @param now - The time, ISO.
 * @returns The row, or `null` when it is no part of the conversation.
 */
export const rowOf = (
  input: HookInput,
  now: string,
): Record<string, unknown> | null => {
  if (input.agent_id !== undefined) return null;
  const row = (id: string, rest: object) => ({
    parentUuid: null,
    isSidechain: false,
    uuid: uuidOf(input.session_id, id),
    timestamp: now,
    sessionId: input.session_id,
    cwd: input.cwd,
    ...rest,
  });
  const { prompt } = input;
  if (prompt !== undefined) {
    const origin = originOf(prompt);
    return row(input.prompt_id ?? `${now} ${prompt}`, {
      type: 'user',
      message: { role: 'user', content: prompt },
      ...(origin === undefined ? {} : { origin }),
    });
  }
  const text = spokenText(input);
  return text === null
    ? null
    : row(input.tool_use_id ?? `${now} ${text}`, {
        type: 'assistant',
        message: { role: 'assistant', content: [{ type: 'text', text }] },
      });
};
