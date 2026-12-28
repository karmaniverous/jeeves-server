/**
 * Sends a claude.ai project's main chat through the connector (server spec 3.23, Design 18), where its network refuses the instance and nobody can change that. At a turn's end what is new goes into files, which Claude is asked to open; the plugin's connector hook in `hooks.json` gives a file's text to `server_transcript` as it is opened, and a hook here notes that. Reads the log and the shared file; reads and writes the state file; writes and deletes the files.
 *
 * @packageDocumentation
 */

import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { z } from 'zod';

import type { StateFile } from '../../contracts/stateFile.js';
import type { TranscriptBatch } from '../../contracts/transcriptBatch.js';
import type { HookContext, HookHandler } from '../context.js';
import { parseJson } from '../json.js';
import { holdOutput, type HookOutput } from '../output.js';
import { attended, mainChatOf } from '../sharing/place.js';
import { readState, updateState } from '../state/store.js';
import { fill } from '../text.js';
import { toolText } from '../toolInput.js';
import { shipJob } from './hooks.js';
import { newUnits } from './newUnits.js';
import { outboxOf } from './ownLog.js';
import { permitFor } from './permit.js';
import { MAIN_LOG, mainLog } from './shipState.js';

/** The chunk in a file stays below this. `Read` cuts a file at 25,000 tokens, and a token is a byte at least, so it gives the file whole whatever it says. */
export const MAX_FILE_BYTES = 24_000;

/** At most this many files at the end of one turn; the rest waits for the next. A line's parts stay together, however many. */
export const MAX_FILES = 8;

/** Claude is asked this often to open files, with the log getting no further, before it is asked no more. */
export const MAX_UNOPENED = 3;

/** What `Read` answers with for a text file. */
const readSchema = z.looseObject({
  file: z.looseObject({ content: z.string() }),
});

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

/** A file to write. */
interface Batch {
  text: string;
  /** How far the log is there with it. */
  end: number;
  /** Where what it holds ends in the log. */
  upTo: number;
}

/** What a turn's end writes. */
interface Plan {
  batches: Batch[];
  /** How far the log was read. */
  read: number;
}

/**
 * The conversation from a place in the log on, as many files as one turn takes.
 *
 * @param context - The hook's context.
 * @param state - The session's state.
 * @param from - The place.
 * @returns The files, in order.
 */
const planFrom = async (
  context: HookContext,
  state: StateFile,
  from: number,
): Promise<Plan> => {
  const found = await newUnits(shipJob(context), state, 'pass', {
    limit: MAX_FILE_BYTES,
    from,
  });
  const batches: Batch[] = [];
  let done = from;
  for (const { chunks, endOffset } of found?.units ?? []) {
    if (batches.length > 0 && batches.length + chunks.length > MAX_FILES) break;
    for (const [i, chunk] of chunks.entries())
      batches.push({
        text: JSON.stringify({
          v: 1,
          project: state.sending?.mainChat,
          chunk,
        } satisfies TranscriptBatch),
        // A line in parts is there once all of them are.
        end: i === chunks.length - 1 ? endOffset : done,
        upTo: endOffset,
      });
    done = endOffset;
  }
  return { batches, read: found?.end ?? from };
};

/**
 * What to write at the end of a turn: what is new and, before it, what was new
 * the last time. A hook can't tell whether the connector took that, and the
 * instance files a row once, however often it comes. Where that leaves no room
 * for anything new, it is left out.
 *
 * @param context - The hook's context.
 * @param state - The session's state.
 * @param acked - How far the log is there.
 * @returns The files; none where nothing was added to the log.
 */
const planNext = async (
  context: HookContext,
  state: StateFile,
  acked: number,
): Promise<Plan> => {
  const last = state.sending?.outbox;
  // A log that began anew is behind what was written of the old one.
  const from = Math.min(last?.from ?? acked, acked);
  const plan = await planFrom(context, state, from);
  if (plan.read === last?.read) return { ...plan, batches: [] };
  return plan.batches.some(({ end }) => end > acked)
    ? plan
    : planFrom(context, state, acked);
};

/**
 * At the end of a turn: puts what is new into files, in place of those of the
 * turn before, and keeps Claude from ending it before it has opened them.
 * Never twice in a turn, and never where nobody is there. Where the log
 * gets no further time after time, Claude is asked no more, and tells the
 * person once.
 *
 * @param context - The hook's context.
 * @returns What Claude has to do first, or nothing.
 */
export const outboxHold = async (
  context: HookContext,
): Promise<HookOutput | null> => {
  if (context.input.stop_hook_active === true || attended(context.env) === 'no')
    return null;
  const state = await readState(context.paths.file);
  if (state === null || (await permitFor(context, state))?.kind !== 'connector')
    return null;
  const last = state.sending?.outbox;
  const from = mainLog(state)?.acked ?? 0;
  // Nothing that was to be opened first was, since the last time.
  const unopened =
    last === undefined || from > last.from ? 0 : (last.unopened ?? 0) + 1;
  if (unopened > MAX_UNOPENED) return null;
  const { batches, read } = await planNext(context, state, from);
  if (batches.length === 0) return null;
  const folder = outboxOf(context, state.sessionId);
  await rm(folder, { recursive: true, force: true });
  const files = batches.map(({ end, upTo }, i) => ({
    file: `${String(from)}-${String(i + 1)}.json`,
    end,
    // Opened the last time, so it needn't be again.
    ...(upTo <= from && { opened: true }),
  }));
  const name = context.instance.displayName;
  const gaveUp = unopened === MAX_UNOPENED;
  if (!gaveUp) {
    await mkdir(folder, { recursive: true, mode: 0o700 });
    for (const [i, { file }] of files.entries())
      await writeFile(join(folder, file), batches[i].text, { mode: 0o600 });
  }
  await updateState(
    context.paths,
    context.session,
    (now) => ({
      ...now,
      sending: { ...now.sending, outbox: { files, from, read, unopened } },
    }),
    context.now(),
  );
  return holdOutput(
    gaveUp
      ? fill('sharingOutboxStopped', { name })
      : fill('sharingOutbox', {
          name,
          files: files.map(({ file }) => `- ${join(folder, file)}`).join('\n'),
        }),
  );
};

/** The state once a file was opened: the log is there as far as every file before was too. */
const withOpened = (state: StateFile, name: string): StateFile | null => {
  const entry = mainLog(state);
  const outbox = state.sending?.outbox;
  if (entry === undefined || outbox === undefined) return null;
  const files = outbox.files.map((at) =>
    at.file === name ? { ...at, opened: true } : at,
  );
  const missing = files.findIndex(({ opened }) => opened !== true);
  const done = missing === -1 ? files : files.slice(0, missing);
  const acked = Math.max(entry.acked, ...done.map(({ end }) => end));
  return {
    ...state,
    logs: { ...state.logs, [MAIN_LOG]: { ...entry, acked } },
    sending: { ...state.sending, outbox: { ...outbox, files } },
  };
};

/**
 * After Claude opened one of the files: notes that, and leaves the text, which
 * Claude has already, out of its context. The connector hook runs beside this
 * one and tells Claude itself when it fails.
 *
 * @param context - The hook's context.
 * @returns What Claude sees in place of the text; nothing for another file, or
 *   one not opened whole.
 */
export const outboxReadHook: HookHandler = async (context) => {
  const { input } = context;
  const path = toolText(input, 'file_path');
  const read = readSchema.safeParse(input.tool_response);
  if (
    dirname(path) !== outboxOf(context, input.session_id) ||
    !read.success ||
    parseJson(read.data.file.content) === undefined
  )
    return null;
  await updateState(
    context.paths,
    context.session,
    (state) => withOpened(state, basename(path)),
    context.now(),
  );
  const file = {
    ...read.data.file,
    content: fill('sharingOutboxRead', {}),
    numLines: 1,
    totalLines: 1,
  };
  return {
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      updatedToolOutput: { ...read.data, file },
    },
  };
};
