import { copyFile, readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  type TranscriptBatch,
  transcriptBatchSchema,
} from '../../contracts/transcriptBatch.js';
import { PASS } from '../../test/eventServer.js';
import { filled } from '../../test/filled.js';
import { hookInputs, SESSION_ID } from '../../test/hookInputs.js';
import {
  type SendingSession,
  sendingSession,
} from '../../test/sendingSession.js';
import { A, B, type Instance } from '../../test/sharingSession.js';
import type { HookEnv } from '../settings.js';
import { TEMPLATES } from '../text.js';
import { MAX_FILE_BYTES, MAX_FILES, MAX_UNOPENED } from './outbox.js';
import { ASK_AGAIN_MS } from './ticket.js';

let open: SendingSession | undefined;
afterEach(async () => {
  await open?.remove();
  open = undefined;
});

const ON = { sharing: 'on', level: 'session' } as const;
const OFF = { sharing: 'off', level: 'session' } as const;

const PROJECT: HookEnv = {
  CLAUDE_CODE_REMOTE: 'true',
  CLAUDE_CODE_PROJECTS_SESSION: '1',
};

/** What `fetch` throws where the environment's network refuses the instance. */
const REFUSED = new TypeError('fetch failed', {
  cause: new Error('Proxy response (403) !== 200 when HTTP Tunneling'),
});

/** A message of the person's in the main chat. */
const inMain = (text: string): string =>
  `<wake><project id="chan_1" type="project"><message trigger="true" from="human">${text}</message></project></wake>`;

/** The same in a thread. */
const inThread = (text: string): string =>
  `<wake><project id="chan_1" type="project"><thread ts="1"><message trigger="true" from="human">${text}</message></thread></project></wake>`;

/** A session of a project whose network refuses the instance. */
const project = async (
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
const mainChat = async (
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
const end = async (it: SendingSession, active = false): Promise<string[]> => {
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
const read = async (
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
const readAll = async (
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

describe("a project's main chat whose network refuses the instance", () => {
  it('has Claude open what is new at the end of each turn, and once more at the next', async () => {
    const it = await mainChat();
    expect(await readAll(it, await end(it))).toEqual([inMain('one')]);
    await it.prompt(inMain('two'));
    const next = await end(it);
    expect(await readdir(dirname(next[0]))).toEqual(
      next.map((path) => basename(path)),
    );
    // A hook can't tell whether the instance took the first.
    expect(await readAll(it, next)).toEqual([inMain('one'), inMain('two')]);
    await it.prompt(inMain('three'));
    expect(await readAll(it, await end(it))).toEqual([
      inMain('two'),
      inMain('three'),
    ]);
  });

  it('asks for nothing at the end of a turn that added nothing', async () => {
    const it = await mainChat();
    expect(await end(it)).toHaveLength(1);
    // Not even for what Claude didn't open.
    expect(await end(it)).toEqual([]);
  });

  it('gives up once Claude opened nothing time after time, and tells the person once', async () => {
    const it = await mainChat();
    let files: string[] = [];
    for (let i = 0; i < MAX_UNOPENED; i += 1) {
      files = await end(it);
      expect(files).toHaveLength(1);
      await it.prompt(inMain(String(i)));
    }
    expect(await it.stop('last')).toEqual([
      filled(TEMPLATES.sharingOutboxStopped, { name: A.displayName }),
    ]);
    await expect(readdir(dirname(files[0]))).rejects.toThrow('ENOENT');
    await it.prompt(inMain('more'));
    expect(await end(it)).toEqual([]);
  });

  it('goes on where Claude opens a file now and then', async () => {
    const it = await mainChat();
    for (let i = 0; i < 2 * MAX_UNOPENED; i += 1) {
      const files = await end(it);
      expect(files).toHaveLength(1);
      if (i % MAX_UNOPENED === 1) await readAll(it, files);
      await it.prompt(inMain(String(i)));
    }
  });

  it('gives the instance the project and what /event would get', async () => {
    const it = await mainChat();
    const [path] = await end(it);
    const { batch, sees } = await read(it, path);
    expect(batch).toMatchObject({
      project: 'chan_1',
      chunk: { sessionId: SESSION_ID, participant: null, keyVia: 'pass' },
    });
    expect(sees).toEqual({
      type: 'text',
      file: {
        filePath: path,
        content: filled(TEMPLATES.sharingOutboxRead),
        startLine: 1,
        numLines: 1,
        totalLines: 1,
      },
    });
    expect(
      await it.isPrivate(
        `../../outbox/${A.plugin}/${SESSION_ID}/${basename(path)}`,
      ),
    ).toBe(true);
  });

  it('never keeps Claude twice in a turn', async () => {
    const it = await mainChat();
    expect(await end(it, true)).toEqual([]);
    expect(await end(it)).toHaveLength(1);
  });

  it('gives again what Claude did not open, or not whole', async () => {
    const it = await mainChat();
    const [path] = await end(it);
    expect((await read(it, path, '{"v":1,"pro')).sees).toBeUndefined();
    await it.prompt(inMain('two'));
    expect(await readAll(it, await end(it))).toEqual([
      inMain('one'),
      inMain('two'),
    ]);
  });

  it('says nothing of a network, and asks for no new ticket', async () => {
    const it = await project();
    await it.prompt(inMain('one'));
    expect(await it.choose(A, ON)).toBeNull();
    it.later(ASK_AGAIN_MS);
    expect(await it.prompt(inMain('two'))).toEqual([null]);
  });

  it.each([
    ['the person has not chosen', undefined],
    ['they chose not to', OFF],
  ])('keeps everything while %s', async (_, answer) => {
    const it = await project();
    await it.prompt(inMain('one'));
    if (answer !== undefined) await it.choose(A, answer);
    // The question may be due.
    await it.stop('asked');
    expect(await end(it)).toEqual([]);
  });

  it('deletes what waits once the person chose to stop', async () => {
    const it = await mainChat();
    const [path] = await end(it);
    await it.choose(A, OFF);
    await expect(readdir(dirname(path))).rejects.toThrow('ENOENT');
    expect((await it.state()).sending?.outbox).toBeUndefined();
    await it.prompt(inMain('private'));
    expect(await end(it)).toEqual([]);
  });

  it('is sent by the plugin of the chosen instance alone', async () => {
    const it = await project([A, B]);
    await it.prompt(inMain('one'));
    await it.choose(A, OFF);
    await it.choose(B, ON);
    const [a, b] = await it.stop('chosen');
    expect(a).toBeNull();
    expect(b).toContain(B.plugin);
  });

  it('is left alone where nobody is there', async () => {
    const it = await mainChat();
    it.env({ CLAUDE_CODE_SESSION_ATTENDED: '0' });
    expect(await end(it)).toEqual([]);
  });

  it('waits for the usual way where only the trade failed', async () => {
    const it = await project();
    it.server.trade = { status: 500 };
    await it.prompt(inMain('one'));
    await it.choose(A, ON);
    expect(await end(it)).toEqual([]);
  });

  it('sends by itself once the network lets it', async () => {
    const it = await mainChat();
    it.server.trade = { status: 200, pass: PASS };
    await it.answer(A, ON);
    expect(await end(it)).toEqual([]);
    await it.hook(A, 'stop', hookInputs.stop, { transcript_path: '' });
    expect(it.sent()).toEqual([[inMain('one')]]);
  });

  it('notes nothing of a file elsewhere, by whatever name', async () => {
    const it = await mainChat();
    const [path] = await end(it);
    const copy = join(it.jeevesDir, basename(path));
    await copyFile(path, copy);
    expect((await read(it, copy)).sees).toBeUndefined();
    expect((await it.state()).logs.main.acked).toBe(0);
  });
});

describe('a long conversation', () => {
  it('goes in files that Read gives whole, a few a turn', async () => {
    const it = await mainChat();
    const long = (i: number) => inMain(`${String(i)} ${'x'.repeat(20_000)}`);
    for (let i = 0; i <= MAX_FILES; i += 1) await it.prompt(long(i));
    const files = await end(it);
    expect(files).toHaveLength(MAX_FILES);
    for (const path of files)
      expect((await readFile(path)).length).toBeLessThan(MAX_FILE_BYTES + 100);
    const first = await readAll(it, files);
    const rest = await readAll(it, await end(it));
    expect([...first, ...rest]).toEqual([
      inMain('one'),
      ...Array.from({ length: MAX_FILES + 1 }, (_, i) => long(i)),
    ]);
  });

  it('is taken as there only as far as every file was opened', async () => {
    const it = await mainChat();
    await it.prompt(inMain('y'.repeat(70_000)));
    const files = await end(it);
    // The first message, and the parts of the second.
    expect(files).toHaveLength(4);
    const [first, ...parts] = files;
    for (const path of parts) await read(it, path);
    expect((await it.state()).logs.main.acked).toBe(0);
    const { batch } = await read(it, first);
    const { acked } = (await it.state()).logs.main;
    expect(acked).toBeGreaterThan(batch.chunk.endOffset);
    expect(await end(it)).toEqual([]);
  });

  it('has every part of one message in the same turn, however many', async () => {
    const it = await mainChat(inMain('z'.repeat(400_000)));
    const files = await end(it);
    expect(files.length).toBeGreaterThan(MAX_FILES);
    for (const path of files.slice(0, -1)) await read(it, path);
    expect((await it.state()).logs.main.acked).toBe(0);
    await read(it, files[files.length - 1]);
    expect(await end(it)).toEqual([]);
  });
});

describe('any other session whose network refuses the instance', () => {
  it('is not sent this way, but its person is told', async () => {
    const it = await project();
    await it.prompt(inThread('one'));
    expect(await it.choose(A, ON)).not.toBeNull();
    expect(await end(it)).toEqual([]);
  });
});
