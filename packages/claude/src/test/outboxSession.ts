/**
 * A claude.ai project's session whose network refuses the instance: the messages in their envelopes, the end of a turn, and Claude opening the files it is asked to. Test support only.
 *
 * @packageDocumentation
 */

import { readFile } from 'node:fs/promises';

import { afterEach, expect } from 'vitest';

import {
  type TranscriptBatch,
  transcriptBatchSchema,
} from '../contracts/transcriptBatch.js';
import type { HookEnv } from '../hooks/settings.js';
import { TEMPLATES } from '../hooks/text.js';
import { filled } from './filled.js';
import { hookInputs } from './hookInputs.js';
import { type SendingSession, sendingSession } from './sendingSession.js';
import { A, type Instance } from './sharingSession.js';

let open: SendingSession | undefined;
afterEach(async () => {
  await open?.remove();
  open = undefined;
});

export const ON = { sharing: 'on', level: 'session' } as const;
export const OFF = { sharing: 'off', level: 'session' } as const;

const PROJECT: HookEnv = {
  CLAUDE_CODE_REMOTE: 'true',
  CLAUDE_CODE_PROJECTS_SESSION: '1',
};

/** What `fetch` throws where the environment's network refuses the instance. */
const REFUSED = new TypeError('fetch failed', {
  cause: new Error('Proxy response (403) !== 200 when HTTP Tunneling'),
});

/** A message of the person's in the main chat. */
export const inMain = (text: string): string =>
  `<wake><project id="chan_1" type="project"><message trigger="true" from="human">${text}</message></project></wake>`;

/** The same in a thread. */
export const inThread = (text: string): string =>
  `<wake><project id="chan_1" type="project"><thread ts="1"><message trigger="true" from="human">${text}</message></thread></project></wake>`;

/** A session of a project whose network refuses the instance. */
export const project = async (
  instances: readonly Instance[] = [A],
  env: HookEnv = {},
): Promise<SendingSession> => {
  open = await sendingSession(instances, { ...PROJECT, ...env });
  open.input({ transcript_path: '' });
  open.server.trade = REFUSED;
  await open.start();
  return open;
};

/** Its main chat, once the person chose to save it. */
export const mainChat = async (
  first = inMain('one'),
  env: HookEnv = {},
): Promise<SendingSession> => {
  const it = await project([A], env);
  await it.prompt(first);
  await it.choose(A, ON);
  return it;
};

let turn = 0;

/** A turn ends: the files Claude is asked to open. */
export const end = async (
  it: SendingSession,
  active = false,
): Promise<string[]> => {
  const [hold] = await it.stop(`turn-${String((turn += 1))}`, active);
  if (hold === null) return [];
  const files = [...hold.matchAll(/^- (.+)$/gm)].map(([, file]) => file);
  expect(hold).toBe(
    filled(TEMPLATES.sharingOutbox, {
      name: A.displayName,
      files: files.map((file) => `- ${file}`).join('\n'),
    }),
  );
  return files;
};

/** Claude opens a file: gives its text, and what Claude sees of it. */
export const read = async (
  it: SendingSession,
  path: string,
  content?: string,
): Promise<{ batch: TranscriptBatch; sees: unknown }> => {
  const text = await readFile(path, 'utf8');
  const file = { filePath: path, content: content ?? text, startLine: 1 };
  const output = await it.hook(A, 'outbox-read', hookInputs.postToolUseMcp, {
    tool_name: 'Read',
    tool_input: { file_path: path },
    tool_response: { type: 'text', file },
  });
  return {
    batch: transcriptBatchSchema.parse(JSON.parse(text)),
    sees: output?.hookSpecificOutput?.updatedToolOutput,
  };
};

/** Claude opens them all: the messages in them. */
export const readAll = async (
  it: SendingSession,
  files: readonly string[],
): Promise<string[]> => {
  const said: string[] = [];
  for (const path of files)
    for (const line of (await read(it, path)).batch.chunk.lines)
      said.push(
        (JSON.parse(line) as { message: { content: string } }).message.content,
      );
  return said;
};
