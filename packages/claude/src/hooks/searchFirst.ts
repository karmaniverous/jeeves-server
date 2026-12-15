/**
 * The search-first reminder's bookkeeping (Claude plugin spec §4.6, Decisions 21-23, 26): which group a tool call belongs to, whether its group still gets a reminder (until a search answers one, at most 3 a session), and what a search marks. Pure.
 *
 * @packageDocumentation
 */

import type { InstanceFile } from '../contracts/instanceFile.js';
import type { StateFile } from '../contracts/stateFile.js';
import { commandWords } from './commandWords.js';
import type { HookInput } from './input.js';
import { instanceUrls } from './instanceUrls.js';
import { toolText } from './toolInput.js';

/** A reminder group. */
export type ReminderGroup = keyof StateFile['reminders'];

/** A group's reminders a session. */
export const MAX_REMINDERS = 3;

/** A shell command that searches files. */
const SHELL_SEARCH = commandWords(['grep', 'egrep', 'fgrep', 'rg', 'find']);

/**
 * The researcher's agent type: the plugin's own `researcher` agent.
 *
 * @param instance - The instance file.
 * @returns `jeeves-<instance>:researcher`.
 */
export const researcherType = (instance: InstanceFile): string =>
  `${instance.plugin}:researcher`;

/**
 * The reminder group of a tool call: the filesystem group (`Grep`, `Glob`,
 * `Bash` running `grep`, `rg` or `find`) or the web and research group
 * (`WebSearch`, `WebFetch`, `Agent`), leaving out the researcher and a fetch
 * of the instance, which a guard refuses.
 *
 * @param input - The hook input.
 * @param instance - The instance file.
 * @returns The group, or `null` for a call no reminder follows.
 */
export const reminderGroup = (
  input: HookInput,
  instance: InstanceFile,
): ReminderGroup | null => {
  switch (input.tool_name) {
    case 'Grep':
    case 'Glob':
      return 'filesystem';
    case 'Bash':
      return SHELL_SEARCH.test(toolText(input, 'command'))
        ? 'filesystem'
        : null;
    case 'WebSearch':
      return 'web';
    case 'WebFetch':
      return instanceUrls(toolText(input, 'url'), instance).length > 0
        ? null
        : 'web';
    case 'Agent':
      return toolText(input, 'subagent_type') === researcherType(instance)
        ? null
        : 'web';
    default:
      return null;
  }
};

/**
 * Takes one of the group's reminders.
 *
 * @param state - The session's state.
 * @param group - The group.
 * @returns The state with the reminder counted, or `null` when the group
 *   gets no more: a search answered one, or it had its 3.
 */
export const takeReminder = (
  state: StateFile,
  group: ReminderGroup,
): StateFile | null => {
  const reminder = state.reminders[group];
  if (reminder.answered || reminder.count >= MAX_REMINDERS) return null;
  return {
    ...state,
    reminders: {
      ...state.reminders,
      [group]: { ...reminder, count: reminder.count + 1 },
    },
  };
};

/**
 * Marks a search of the instance: the session searched, and each group
 * that had a reminder is answered. A group with none yet still gets its
 * first.
 *
 * @param state - The session's state.
 * @returns The new state.
 */
export const markSearched = (state: StateFile): StateFile => ({
  ...state,
  searched: true,
  reminders: {
    filesystem: answer(state.reminders.filesystem),
    web: answer(state.reminders.web),
  },
});

/**
 * A group's reminder state after a search.
 *
 * @param reminder - The group's state.
 * @returns Answered when it had a reminder.
 */
const answer = (
  reminder: StateFile['reminders'][ReminderGroup],
): StateFile['reminders'][ReminderGroup] =>
  reminder.count > 0 ? { ...reminder, answered: true } : reminder;
