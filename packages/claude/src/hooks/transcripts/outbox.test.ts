import { readdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { PASS } from '../../test/eventServer.js';
import { filled } from '../../test/filled.js';
import { hookInputs, SESSION_ID } from '../../test/hookInputs.js';
import {
  call,
  end,
  endText,
  inMain,
  mainChat,
  namesIn,
  OFF,
  ON,
  project,
  read,
  sendAll,
} from '../../test/outboxSession.js';
import { A, B } from '../../test/sharingSession.js';
import type { HookEnv } from '../settings.js';
import * as store from '../state/store.js';
import { TEMPLATES } from '../text.js';
import { MAX_FILES } from './batches.js';
import { MAX_FAILED } from './outbox.js';
import { ASK_AGAIN_MS } from './ticket.js';

/** A key is set up in the environment, as before 3.23. */
const KEYED: HookEnv = {
  JEEVES_SHARE_TRANSCRIPTS: 'true',
  JEEVES_TRANSCRIPT_PROJECTS: '/home/ann',
};

describe("a project's main chat", () => {
  it('has Claude send what is new at the end of each turn', async () => {
    const it = await mainChat();
    const first = await end(it);
    expect(await sendAll(it, first)).toEqual([inMain('one')]);
    await it.prompt(inMain('two'));
    const next = await end(it);
    expect(await readdir(dirname(next[0]))).toEqual(
      next.map((path) => basename(path)),
    );
    expect(await sendAll(it, next)).toEqual([inMain('two')]);
    expect(await end(it)).toEqual([]);
  });

  it('never has the hooks try, whether the network would let them or not', async () => {
    const it = await mainChat();
    it.server.trade = { status: 200, pass: PASS };
    const before = it.server.tickets.length;
    await it.answer(A, ON);
    await it.prompt(inMain('two'));
    it.later(ASK_AGAIN_MS);
    // Nor is Claude asked for a new ticket.
    expect(await it.prompt(inMain('three'))).toEqual([null]);
    await it.hook(A, 'stop', hookInputs.stop, { transcript_path: '' });
    expect(it.server.tickets).toHaveLength(before);
    expect(it.sent()).toEqual([]);
    expect((await it.state()).failures.count).toBe(0);
  });

  it('has the hooks send nothing with a key either, once the instance keeps it', async () => {
    const it = await mainChat(undefined, KEYED);
    await it.hook(A, 'stop', hookInputs.stop, { transcript_path: '' });
    expect(it.sent()).toEqual([]);
    expect(await end(it)).toHaveLength(1);
  });

  it('leaves one that only a key saves to the hooks', async () => {
    const it = await project([A], KEYED);
    await it.prompt(inMain('one'));
    await it.answer(A, { sharing: 'ask' });
    expect(await end(it)).toEqual([]);
    await it.hook(A, 'stop', hookInputs.stop, { transcript_path: '' });
    expect(it.sent()).toEqual([[inMain('one')]]);
  });

  it('sends nothing that was said before saving goes on again', async () => {
    const it = await mainChat();
    const file = join(it.jeevesDir, A.plugin, `${SESSION_ID}.json`);
    const { sending, ...state } = await it.state();
    const paused = { ...sending, paused: true };
    await writeFile(file, JSON.stringify({ ...state, sending: paused }));
    expect(await end(it)).toEqual([]);
  });

  it('writes and asks nothing once the hook beside it heard a no', async () => {
    const it = await mainChat();
    const update = store.updateState;
    vi.spyOn(store, 'updateState').mockImplementationOnce(
      (paths, session, change, now, options) =>
        update(
          paths,
          session,
          (state, created) =>
            change(
              { ...state, sending: { ...state.sending, paused: true } },
              created,
            ),
          now,
          options,
        ),
    );
    expect(await end(it)).toEqual([]);
    vi.restoreAllMocks();
    const names = await readdir(join(it.jeevesDir, A.plugin));
    expect(names.filter((name) => name.endsWith('.outbox'))).toEqual([]);
  });

  it('names the session, its project and who said what', async () => {
    const it = await mainChat();
    const [path] = await end(it);
    expect(await read(path)).toMatchObject({
      part: basename(path),
      session: SESSION_ID,
      project: 'chan_1',
      messages: [{ from: 'user', text: inMain('one') }],
    });
    expect(
      await it.isPrivate(`${A.plugin}/${SESSION_ID}.outbox/${basename(path)}`),
    ).toBe(true);
  });

  it('gives again what did not arrive, with what was said since', async () => {
    const it = await mainChat();
    const [path] = await end(it);
    await call(it, path, {}, { stored: false, sharing: 'off' });
    await it.prompt(inMain('two'));
    expect(await sendAll(it, await end(it))).toEqual([
      inMain('one'),
      inMain('two'),
    ]);
  });

  it('takes a call that names no file as the first still to send', async () => {
    const it = await mainChat();
    const [path] = await end(it);
    await call(it, path, { part: '0-l.json' });
    await it.prompt(inMain('two'));
    expect(await sendAll(it, await end(it))).toEqual([inMain('two')]);
  });

  it('notes nothing of a call for another session', async () => {
    const it = await mainChat();
    const [path] = await end(it);
    await call(it, path, { session: 'another' });
    expect((await it.state()).logs.main.acked).toBe(0);
  });

  it('goes in a few calls a turn, and is there only as far as each arrived', async () => {
    const it = await mainChat();
    const long = (i: number) => inMain(`${String(i)} ${'x'.repeat(15_000)}`);
    for (let i = 0; i <= MAX_FILES; i += 1) await it.prompt(long(i));
    const files = await end(it);
    expect(files).toHaveLength(MAX_FILES);
    await call(it, files[1]);
    expect((await it.state()).logs.main.acked).toBe(0);
    const first = [];
    for (const path of files)
      first.push(...(await read(path)).messages.map(({ text }) => text));
    await call(it, files[0]);
    expect([...first, ...(await sendAll(it, await end(it)))]).toEqual([
      inMain('one'),
      ...Array.from({ length: MAX_FILES + 1 }, (_, i) => long(i)),
    ]);
  });

  it('gives up once nothing arrived time after time, tells the person once, and starts afresh when they ask', async () => {
    const it = await mainChat();
    let files: string[] = [];
    for (let i = 0; i < MAX_FAILED; i += 1) {
      files = await end(it);
      expect(files).toHaveLength(1);
      await it.prompt(inMain(String(i)));
    }
    const { text } = await endText(it);
    expect(text).toBe(filled(TEMPLATES.sharingOutboxStopped, namesIn(text)));
    await expect(readdir(dirname(files[0]))).rejects.toThrow('ENOENT');
    await it.prompt(inMain('more'));
    expect(await end(it)).toEqual([]);
    await it.choose(A, ON);
    expect(await sendAll(it, await end(it))).toEqual(
      ['one', '0', '1', 'more'].map(inMain),
    );
  });

  it('does not count a turn that added nothing', async () => {
    const it = await mainChat();
    expect(await end(it)).toHaveLength(1);
    for (let i = 0; i <= MAX_FAILED; i += 1) expect(await end(it)).toEqual([]);
    await it.prompt(inMain('two'));
    expect(await end(it)).toHaveLength(1);
  });

  it('never keeps Claude twice in a turn', async () => {
    const it = await mainChat();
    expect(await end(it, true)).toEqual([]);
    expect(await end(it)).toHaveLength(1);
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

  it('is sent for the chosen instance alone', async () => {
    const it = await project([A, B]);
    await it.prompt(inMain('one'));
    await it.answer(A, { sharing: 'on', level: 'person' });
    await it.choose(B, ON);
    const [a, b] = await it.stop('chosen');
    expect(a).toBeNull();
    expect(b).toContain(B.plugin);
  });

  it('is left alone where nobody is there', async () => {
    const it = await mainChat();
    it.env({ CLAUDE_CODE_SESSION_ATTENDED: '0' });
    expect((await endText(it)).text).toBeNull();
  });

  it('starts anew with a log that does', async () => {
    const it = await mainChat();
    await sendAll(it, await end(it));
    await rm(join(it.jeevesDir, A.plugin, `${SESSION_ID}.project.jsonl`));
    await it.prompt(inMain('new'));
    expect(await sendAll(it, await end(it))).toEqual([inMain('new')]);
  });
});
