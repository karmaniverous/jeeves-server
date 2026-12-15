/**
 * `SubagentStart` and `UserPromptSubmit` (Claude plugin spec §4.6, Decisions 9, 26): the corpus note for a subagent, and the browse path of an instance link in a prompt. Neither treats a `UserPromptSubmit` as a person's turn: a subagent's hand-back fires one too (Decision 64). Reads the state file.
 *
 * @packageDocumentation
 */

import { type HookHandler, nameContext } from './context.js';
import { corpusNote } from './grounding.js';
import { browsePathOf, instanceUrls } from './instanceUrls.js';
import { contextOutput } from './output.js';
import { readState } from './state/store.js';
import { fill } from './text.js';
import { toolMention } from './toolNames.js';

/**
 * Tells a subagent what the corpus holds, and to search it first.
 *
 * @param context - The hook's context.
 * @returns The corpus note.
 */
export const subagentStartHook: HookHandler = async (context) => {
  const state = await readState(context.paths.file);
  return contextOutput(
    'SubagentStart',
    corpusNote(
      context.instance,
      nameContext(context, state?.ownNameSeen ?? false),
    ),
  );
};

/**
 * Gives the browse path of each page or raw link on the instance in the
 * prompt, and the tool to read it with.
 *
 * @param context - The hook's context.
 * @returns The paths, or nothing when the prompt has no such link.
 */
export const userPromptSubmitHook: HookHandler = async (context) => {
  const { instance } = context;
  const links = new Map<string, string>();
  for (const url of instanceUrls(context.input.prompt ?? '', instance)) {
    const path = browsePathOf(url);
    if (path !== null) links.set(url.href, path);
  }
  if (links.size === 0) return null;
  const state = await readState(context.paths.file);
  const tool = toolMention(
    'server_file_content',
    nameContext(context, state?.ownNameSeen ?? false),
    instance.displayName,
  );
  return contextOutput(
    'UserPromptSubmit',
    [...links]
      .map(([link, path]) =>
        fill('browsePath', { link, path, name: instance.displayName, tool }),
      )
      .join('\n'),
  );
};
