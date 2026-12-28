/**
 * Has Claude send the conversation itself (server spec 3.23, Design 19): where the network of a claude.ai project's main chat shuts the hooks off, and anywhere once they failed to. At a turn's end what is new goes into files, which Claude is asked to open and pass to `server_transcript`; the hook after that call notes what arrived. Reads the log and the shared file; reads and writes the state file; writes and deletes the files.
 *
 * @packageDocumentation
 */

import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { StateFile } from '../../contracts/stateFile.js';
import {
  TRANSCRIPT_TOOL,
  type TranscriptBatch,
  transcriptStoredSchema,
} from '../../contracts/transcriptBatch.js';
import { type HookContext, stateNameContext } from '../context.js';
import { holdOutput, type HookOutput } from '../output.js';
import { attended, mainChatOf } from '../sharing/place.js';
import { readState, updateState } from '../state/store.js';
import { fill } from '../text.js';
import { toolText, valuesOf } from '../toolInput.js';
import { endAnchored, toolMention } from '../toolNames.js';
import { type Batch, batchesOf } from './batches.js';
import { shipJob } from './hooks.js';
import { newSaid } from './newUnits.js';
import { describeStatus } from './notice.js';
import { logPathOf, outboxOf } from './ownLog.js';
import { claudeSends } from './permit.js';
import { awaitReply } from './reply.js';
import { MAIN_LOG, mainLog, withLogPath } from './shipState.js';

/** Claude is asked this many turns in a row without getting further in the log before it is asked no more. */
export const MAX_FAILED = 2;

/** `server_transcript`, on whichever connector. */
const TRANSCRIPT = endAnchored(TRANSCRIPT_TOOL);

/**
 * Notes that the session is a claude.ai project's main chat, and which
 * project's, from the message that came in.
 *
 * @param context - The hook's context, at a prompt.
 */
export const noteMainChat = async (context: HookContext): Promise<void> => {
  const project = mainChatOf(context.env, context.input.prompt ?? '');
  if (project === null) return;
  await updateState(
    context.paths,
    context.session,
    (state) => ({
      ...state,
      sending: { ...state.sending, mainChat: project },
    }),
    context.now(),
  );
};

/**
 * What Claude is told: the files to send, or that it is over; and, once a
 * session, to have the person check the network the hooks failed on. Not in a
 * project's main chat, whose network is most often nobody's to change.
 */
const holdText = async (
  context: HookContext,
  { sending, failures }: StateFile,
  paths: readonly string[],
): Promise<string> => {
  const { displayName: name, plugin, publicHost: host } = context.instance;
  const tool = toolMention(
    TRANSCRIPT_TOOL,
    await stateNameContext(context),
    name,
  );
  const help = fill('sharingOutboxHelp', { plugin });
  const files = paths.map((path) => `- ${path}`).join('\n');
  const text =
    paths.length === 0
      ? fill('sharingOutboxStopped', { name, tool, help })
      : fill('sharingOutbox', { name, tool, help, files });
  return sending?.mainChat !== undefined || sending?.networkTold === true
    ? text
    : `${text}\n\n${fill('sharingFallback', {
        name,
        host,
        status: describeStatus(failures.lastStatus),
      })}`;
};

/** The session's state, where Claude is the one to send it. */
const toSend = async (context: HookContext): Promise<StateFile | null> => {
  const state = await readState(context.paths.file);
  return state !== null && (await claudeSends(context, state)) ? state : null;
};

/** What one call sends. */
const textOf = (
  { sessionId, cwd, sending }: StateFile,
  part: string,
  { messages }: Batch,
): string =>
  JSON.stringify({
    part,
    session: sessionId,
    project: sending?.project ?? sending?.mainChat,
    cwd,
    messages,
  } satisfies TranscriptBatch);

/**
 * At the end of a turn: puts what is new into files, in place of those of the
 * turn before, and keeps Claude from ending it before it has sent them. Never
 * twice in a turn, and never where nobody is there. Where it gets no further
 * turn after turn, Claude is asked no more, and tells the person once.
 *
 * @param context - The hook's context.
 * @returns What Claude has to do first, or nothing.
 */
export const outboxHold = async (
  context: HookContext,
): Promise<HookOutput | null> => {
  if (context.input.stop_hook_active === true || attended(context.env) === 'no')
    return null;
  const path = logPathOf(context);
  if (path === undefined || (await toSend(context)) === null) return null;
  await awaitReply(context, true);
  // The hook that sends runs beside this one: it may have got through by now,
  // or not have noted the log yet.
  const read = await toSend(context);
  if (read === null) return null;
  const noted = (now: StateFile): StateFile => withLogPath(now, path) ?? now;
  const state = noted(read);
  const last = state.sending?.outbox;
  const from = mainLog(state)?.acked ?? 0;
  const failed = last?.from === from ? last.failed + 1 : 0;
  if (failed > MAX_FAILED) return null;
  const said = await newSaid(shipJob(context), state);
  // Nothing was added since Claude was last asked.
  if (said === null || (failed > 0 && said.end === last?.read)) return null;
  const batches = batchesOf(said.lines);
  if (batches.length === 0) return null;
  const folder = outboxOf(context.paths);
  const files = batches.map(({ end }, i) => ({
    file: `${String(from)}-${String(i + 1)}.json`,
    end,
  }));
  const texts = files.map(({ file }, i) => textOf(state, file, batches[i]));
  const paths =
    failed === MAX_FAILED ? [] : files.map(({ file }) => join(folder, file));
  await rm(folder, { recursive: true, force: true });
  if (paths.length > 0) await mkdir(folder, { recursive: true, mode: 0o700 });
  for (const [i, at] of paths.entries())
    await writeFile(at, texts[i], { mode: 0o600 });
  // The hooks beside this one may have got through meanwhile, or heard a no or
  // that another instance has it. After a no that comes later still, they
  // delete the files themselves (`follow`).
  const update =
    (await toSend(context)) === null
      ? null
      : await updateState(
          context.paths,
          context.session,
          (now) =>
            now.sending?.paused === true
              ? null
              : {
                  ...noted(now),
                  sending: {
                    ...now.sending,
                    outbox: { files, from, read: said.end, failed },
                    ...(now.sending?.mainChat === undefined && {
                      networkTold: true,
                    }),
                  },
                },
          context.now(),
        );
  if (update?.changed !== true) {
    await rm(folder, { recursive: true, force: true });
    return null;
  }
  return holdOutput(await holdText(context, state, paths));
};

/**
 * The state once a call arrived: the log is there as far as every file before
 * was sent too. A call that names no file of these, by a slip, counts as the
 * first that wasn't sent.
 */
const withSent = (state: StateFile, part: string): StateFile | null => {
  const entry = mainLog(state);
  const outbox = state.sending?.outbox;
  if (entry === undefined || outbox === undefined) return null;
  const named = outbox.files.findIndex(({ file }) => file === part);
  const at =
    named === -1 ? outbox.files.findIndex(({ sent }) => sent !== true) : named;
  const files = outbox.files.map((file, i) =>
    i === at ? { ...file, sent: true } : file,
  );
  const missing = files.findIndex(({ sent }) => sent !== true);
  const done = missing === -1 ? files : files.slice(0, missing);
  const acked = Math.max(entry.acked, ...done.map(({ end }) => end));
  return {
    ...state,
    logs: { ...state.logs, [MAIN_LOG]: { ...entry, acked } },
    sending: { ...state.sending, outbox: { ...outbox, files } },
  };
};

/**
 * After a call of `server_transcript` for this session: notes that the
 * instance took what it held. It doesn't run after a call that failed.
 *
 * @param context - The hook's context.
 */
export const noteSent = async (context: HookContext): Promise<void> => {
  const { input } = context;
  if (
    !TRANSCRIPT.test(input.tool_name ?? '') ||
    toolText(input, 'session') !== input.session_id ||
    !valuesOf(input.tool_response).some(
      (value) => transcriptStoredSchema.safeParse(value).success,
    )
  )
    return;
  await updateState(
    context.paths,
    context.session,
    (state) => withSent(state, toolText(input, 'part')),
    context.now(),
  );
};
