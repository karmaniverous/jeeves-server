/**
 * The `SessionStart` hook (Claude plugin spec §4.6, §4.13): creates and claims the session's state, adds the grounding note, the thread id and what to do about saving the conversation, and, once a session, checks the instance's status and gives the transcript failure notice when it is due. Reads and writes state files; sends one request to the instance.
 *
 * @packageDocumentation
 */

import { type HookHandler, nameContext, UNKNOWN_VERSION } from './context.js';
import { corpusNote, threadLine } from './grounding.js';
import { contextOutput } from './output.js';
import { planSessionStart, type SessionStartPlan } from './sessionStart.js';
import { startSharing } from './sharing/hooks.js';
import { updateState } from './state/store.js';
import { fetchStatus, statusNotes } from './status.js';
import { failureNotice } from './transcripts/notice.js';

/**
 * Claims the session and grounds Claude.
 *
 * @param context - The hook's context.
 * @returns The grounding note, the thread id, what to do about saving the
 *   conversation and any status notes; nothing for a session another
 *   copy of the plugin already claimed, or when the state couldn't be locked.
 */
export const sessionStartHook: HookHandler = async (context) => {
  const now = context.now();
  const planned: { plan?: SessionStartPlan } = {};
  const update = await updateState(
    context.paths,
    context.session,
    (state) => {
      planned.plan = planSessionStart(
        state,
        context.input.source,
        context.version,
        now,
      );
      return planned.plan.state;
    },
    now,
  );
  const ran = planned.plan;
  if (update === null || ran === undefined) return null;
  const notes: string[] = [];
  if (ran.ground)
    notes.push(
      corpusNote(
        context.instance,
        nameContext(context, update.state.ownNameSeen),
      ),
      threadLine(context.input.session_id),
      ...(await startSharing(context).catch(() => [])),
    );
  if (ran.once) {
    const status = await fetchStatus(context.instance.publicUrl, context.fetch);
    if (status !== null)
      notes.push(
        ...statusNotes(status, {
          instance: context.instance,
          version: context.version === UNKNOWN_VERSION ? null : context.version,
          remote: context.settings.remote,
        }),
      );
    const notice = await failureNotice(context).catch(() => null);
    if (notice !== null) notes.push(notice);
  }
  return notes.length === 0
    ? null
    : contextOutput('SessionStart', notes.join('\n\n'));
};
