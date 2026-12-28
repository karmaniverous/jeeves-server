/**
 * `SubagentStart` and `UserPromptSubmit` (Claude plugin spec §4.6, Decisions 9, 26): the corpus note for a subagent, and, for a prompt, the browse path of an instance link and what is open about saving the conversation, for which it also keeps the prompt where Claude Code has no log. Neither treats a `UserPromptSubmit` as a person's turn: a subagent's hand-back fires one too (Decision 64). Reads and writes the state file.
 *
 * @packageDocumentation
 */

import {
  type HookContext,
  type HookHandler,
  stateNameContext,
} from './context.js';
import { corpusNote } from './grounding.js';
import { browsePathOf, instanceUrls } from './instanceUrls.js';
import { contextOutput } from './output.js';
import { isFromPerson, promptSharing } from './sharing/prompt.js';
import { fill } from './text.js';
import { toolMention } from './toolNames.js';
import { noteMainChat } from './transcripts/outbox.js';
import { noteSaid } from './transcripts/ownLog.js';
import { promptTicket } from './transcripts/ticket.js';

/**
 * Tells a subagent what the corpus holds, and to search it first.
 *
 * @param context - The hook's context.
 * @returns The corpus note.
 */
export const subagentStartHook: HookHandler = async (context) => {
  return contextOutput(
    'SubagentStart',
    corpusNote(context.instance, await stateNameContext(context)),
  );
};

/**
 * The browse path of each page or raw link on the instance in the prompt, and
 * the tool to read it with.
 *
 * @param context - The hook's context.
 * @returns The paths, or `null` when the prompt has no such link.
 */
const browsePaths = async (context: HookContext): Promise<string | null> => {
  const { instance } = context;
  const links = new Map<string, string>();
  for (const url of instanceUrls(context.input.prompt ?? '', instance)) {
    const path = browsePathOf(url);
    if (path !== null) links.set(url.href, path);
  }
  if (links.size === 0) return null;
  const tool = toolMention(
    'server_file_content',
    await stateNameContext(context),
    instance.displayName,
  );
  return [...links]
    .map(([link, path]) =>
      fill('browsePath', { link, path, name: instance.displayName, tool }),
    )
    .join('\n');
};

/**
 * Gives the browse paths of the instance's links in the prompt, and brings up
 * what is still open about saving the conversation: the question, or something
 * to send it with. In a claude.ai project the prompt goes into the plugin's own
 * log.
 *
 * @param context - The hook's context.
 * @returns All of it, or nothing.
 */
export const userPromptSubmitHook: HookHandler = async (context) => {
  await noteSaid(context).catch(() => undefined);
  await noteMainChat(context).catch(() => undefined);
  const texts = [
    await browsePaths(context),
    await promptSharing(context).catch(() => null),
    isFromPerson(context.input.prompt ?? '')
      ? await promptTicket(context).catch(() => null)
      : null,
  ].filter((text) => text !== null);
  return texts.length === 0
    ? null
    : contextOutput('UserPromptSubmit', texts.join('\n\n'));
};
