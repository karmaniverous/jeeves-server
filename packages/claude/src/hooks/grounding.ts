/**
 * The grounding texts (Claude plugin spec §4.6, Decisions 9, 22-26): the corpus note `SessionStart` and `SubagentStart` add, the thread id line, and the search-first reminder. Pure.
 *
 * @packageDocumentation
 */

import type { InstanceFile } from '../contracts/instanceFile.js';
import { fill, quote } from './text.js';
import { toolMention, type ToolNameContext } from './toolNames.js';

/**
 * How the texts name the instance's `server_search`.
 *
 * @param instance - The instance file.
 * @param names - The own-name rule's context.
 * @returns The mention.
 */
const searchMention = (
  instance: InstanceFile,
  names: ToolNameContext,
): string => toolMention('server_search', names, instance.displayName);

/**
 * The corpus note: the instance is connected, what its corpus holds, and
 * to search it first.
 *
 * @param instance - The instance file.
 * @param names - The own-name rule's context.
 * @returns The note.
 */
export const corpusNote = (
  instance: InstanceFile,
  names: ToolNameContext,
): string =>
  fill('corpus', {
    name: instance.displayName,
    search: searchMention(instance, names),
    description: quote(instance.description),
  });

/**
 * The thread id line, for `jeeves-record`.
 *
 * @param threadId - The session's id.
 * @returns The line.
 */
export const threadLine = (threadId: string): string =>
  fill('thread', { thread: threadId });

/**
 * The search-first reminder for one tool call.
 *
 * @param instance - The instance file.
 * @param names - The own-name rule's context.
 * @param tool - The tool just called.
 * @returns The reminder.
 */
export const reminderText = (
  instance: InstanceFile,
  names: ToolNameContext,
  tool: string,
): string =>
  fill('reminder', {
    search: searchMention(instance, names),
    description: quote(instance.description),
    tool,
  });
