/**
 * A claude.ai project's session whose network refuses the instance: the messages in their envelopes, the end of a turn, and Claude sending the files it is asked to. Test support only.
 *
 * @packageDocumentation
 */

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, expect } from 'vitest';

import {
  type TranscriptBatch,
  transcriptBatchSchema,
} from '../contracts/transcriptBatch.js';
import type { HookEnv } from '../hooks/settings.js';
import { TEMPLATES } from '../hooks/text.js';
import { filled } from './filled.js';
import { hookInputs, SESSION_ID } from './hookInputs.js';
import { type SendingSession, sendingSession } from './sendingSession.js';
import { A, B, type Instance } from './sharingSession.js';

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
export const REFUSED = new TypeError('fetch failed', {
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
  open.server.shut = REFUSED;
  await open.start();
  return open;
};

/** The person has the other instance keep the session. */
export const chooseOther = async (it: SendingSession): Promise<void> => {
  const path = join(it.jeevesDir, 'sessions', `${SESSION_ID}.json`);
  await writeFile(
    path,
    JSON.stringify({ ...(await it.file()), chosen: B.plugin }),
  );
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

/**
 * The values every text about sending has. The tool has its full name once a
 * session has seen it.
 */
export const namesIn = (text: string | null) => ({
  name: A.displayName,
  tool:
    /`mcp__[\w-]+__server_transcript`/.exec(text ?? '')?.[0] ??
    `\`server_transcript\` on ${A.displayName}`,
  help: filled(TEMPLATES.sharingOutboxHelp, { plugin: A.plugin }),
});

let turn = 0;

/** A turn ends: what Claude is told, and the files it is asked to send. */
export const endText = async (
  it: SendingSession,
  active = false,
): Promise<{ text: string | null; files: string[] }> => {
  const [text] = await it.stop(`turn-${String((turn += 1))}`, active);
  const files = [...(text ?? '').matchAll(/^- (\/.+|[A-Z]:.+)$/gm)];
  return { text, files: files.map(([, file]) => file) };
};

/** The files alone, where that is all Claude is told. */
export const end = async (
  it: SendingSession,
  active = false,
): Promise<string[]> => {
  const { text, files } = await endText(it, active);
  if (text !== null)
    expect(text).toBe(
      filled(TEMPLATES.sharingOutbox, {
        ...namesIn(text),
        files: files.map((file) => `- ${file}`).join('\n'),
      }),
    );
  return files;
};

/** What a file holds. */
export const read = async (path: string): Promise<TranscriptBatch> =>
  transcriptBatchSchema.parse(JSON.parse(await readFile(path, 'utf8')));

/** The instance's answer when it took a call. */
const STORED = { stored: true, sharing: 'on' };

/** Claude calls `server_transcript` with a file's contents, some of them its own way. */
export const call = async (
  it: SendingSession,
  path: string,
  changes: object = {},
  answer: object = STORED,
): Promise<void> => {
  await it.hook(A, 'post-tool-use', hookInputs.postToolUseMcp, {
    tool_name: `mcp__${A.plugin}__server_transcript`,
    tool_input: { ...(await read(path)), ...changes },
    tool_response: [{ type: 'text', text: JSON.stringify(answer) }],
  });
};

/** Claude sends them all: the messages in them. */
export const sendAll = async (
  it: SendingSession,
  files: readonly string[],
): Promise<string[]> => {
  const said: string[] = [];
  for (const path of files) {
    said.push(...(await read(path)).messages.map(({ text }) => text));
    await call(it, path);
  }
  return said;
};
