/**
 * What the `SessionStart` hook grounds Claude with, for its tests. Test support only.
 *
 * @packageDocumentation
 */

import { quote, TEMPLATES } from '../hooks/text.js';
import { toolPrefixes } from '../hooks/toolNames.js';
import { filled } from './filled.js';
import { SESSION_ID } from './hookInputs.js';
import { INSTANCE } from './hookPlugin.js';

const { local } = toolPrefixes(INSTANCE.plugin);

/**
 * All the hook says: the corpus note, the thread id, then these notes.
 *
 * @param notes - What follows the grounding.
 * @param names - How it names the search tool, and the session's id.
 * @returns The text.
 */
export const grounded = (
  notes: string[] = [],
  { search = `\`${local}server_search\``, thread = SESSION_ID } = {},
): string =>
  [
    filled(TEMPLATES.corpus, {
      name: INSTANCE.displayName,
      search,
      description: quote(INSTANCE.description),
    }),
    filled(TEMPLATES.thread, { thread }),
    ...notes,
  ].join('\n\n');
