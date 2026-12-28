/**
 * Sends a claude.ai project's main chat through the connector (server spec 3.23, Design 18), where its network refuses the instance and nobody can change that. At a turn's end what is new goes into files, which Claude is asked to open; the plugin's connector hook in `hooks.json` gives a file's text to `server_transcript` as it is opened, and a hook here notes that. Reads the log and the shared file; reads and writes the state file; writes and deletes the files.
 *
 * @packageDocumentation
 */

import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { z } from 'zod';

import type { Sending, StateFile } from '../../contracts/stateFile.js';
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

/** The chunk in a file stays below this, so that `Read` gives the file whole. */
export const MAX_FILE_BYTES = 32 * 1024;

/** At most this many files at the end of one turn; the rest waits for the next. A line's parts stay together, however many. */
export const MAX_FILES = 8;

/** What a turn's end wrote goes again with the next one's when it was no more files than this. */
export const MAX_REPEATED = 4;

/** Claude is asked this often to open files, and opens none, before it is asked no more. */
export const MAX_UNOPENED = 3;

/** What one turn's end wrote. */
type Outbox = NonNullable<Sending['outbox']>;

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

/** A file to write: its text, and how far the log is there with it. */
interface Batch {
  text: string;
  end: number;
}

/**
 * What to write at the end of a turn: what is new and, before it, what was new
 * the last time. A hook can't tell whether the connector took that, and the
 * instance files a row once, however often it comes. After many files only
 * what is new goes, so that a long conversation gets on.
 *
 * @param context - The hook's context.
 * @param state - The session's state.
 * @returns The files, in order; none where nothing is new.
 */
const batches = async (
  context: HookContext,
  state: StateFile,
): Promise<Batch[]> => {
  const last = state.sending?.outbox;
  const acked = mainLog(state)?.acked ?? 0;
  const from =
    last !== undefined && last.files.length <= MAX_REPEATED ? last.from : acked;
  const found = await newUnits(shipJob(context), state, 'pass', {
    limit: MAX_FILE_BYTES,
    from,
  });
  const files: Batch[] = [];
  let done = from;
  for (const { chunks, endOffset } of found?.units ?? []) {
    if (files.length > 0 && files.length + chunks.length > MAX_FILES) break;
    for (const [i, chunk] of chunks.entries())
      files.push({
        text: JSON.stringify({
          v: 1,
          project: state.sending?.mainChat,
          chunk,
        } satisfies TranscriptBatch),
        // A line in parts is there once all of them are.
        end: i === chunks.length - 1 ? endOffset : done,
      });
    done = endOffset;
  }
  return done > (last?.files.at(-1)?.end ?? 0) ? files : [];
};

/** How many times in a row Claude was asked, but opened nothing. */
const unopenedSince = (last: Outbox | undefined): number =>
  last === undefined || last.files.some(({ opened }) => opened === true)
    ? 0
    : (last.unopened ?? 0) + 1;

/**
 * At the end of a turn: puts what is new into files, in place of those of the
 * turn before, and keeps Claude from ending it before it has opened them.
 * Never twice in a turn, and never where nobody is there. Where Claude keeps
 * opening none, it is asked no more, and tells the person once.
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
  const unopened = unopenedSince(state.sending?.outbox);
  if (unopened > MAX_UNOPENED) return null;
  const batch = await batches(context, state);
  if (batch.length === 0) return null;
  const folder = outboxOf(context, state.sessionId);
  await rm(folder, { recursive: true, force: true });
  const from = mainLog(state)?.acked ?? 0;
  const files = batch.map(({ end }, i) => ({
    file: `${String(from)}-${String(i + 1)}.json`,
    end,
  }));
  const name = context.instance.displayName;
  const gaveUp = unopened === MAX_UNOPENED;
  if (!gaveUp) {
    await mkdir(folder, { recursive: true, mode: 0o700 });
    for (const [i, { file }] of files.entries())
      await writeFile(join(folder, file), batch[i].text, { mode: 0o600 });
  }
  await updateState(
    context.paths,
    context.session,
    (now) => ({
      ...now,
      sending: { ...now.sending, outbox: { files, from, unopened } },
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
