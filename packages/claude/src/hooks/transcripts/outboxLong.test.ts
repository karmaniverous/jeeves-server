import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { filled } from '../../test/filled.js';
import { SESSION_ID } from '../../test/hookInputs.js';
import {
  end,
  inMain,
  mainChat,
  read,
  readAll,
} from '../../test/outboxSession.js';
import { A } from '../../test/sharingSession.js';
import { TEMPLATES } from '../text.js';
import { MAX_FILES, MAX_UNOPENED } from './outbox.js';

describe('a long conversation', () => {
  it('goes in a few files a turn', async () => {
    const it = await mainChat();
    const long = (i: number) => inMain(`${String(i)} ${'x'.repeat(20_000)}`);
    for (let i = 0; i <= MAX_FILES; i += 1) await it.prompt(long(i));
    const files = await end(it);
    expect(files).toHaveLength(MAX_FILES);
    const first = await readAll(it, files);
    await it.prompt(inMain('last'));
    const rest = await readAll(it, await end(it));
    expect([...first, ...rest]).toEqual([
      inMain('one'),
      ...Array.from({ length: MAX_FILES + 1 }, (_, i) => long(i)),
      inMain('last'),
    ]);
  });

  it('is taken as there only as far as every file was opened', async () => {
    const it = await mainChat();
    await it.prompt(inMain('y'.repeat(70_000)));
    const files = await end(it);
    const [first, ...parts] = files;
    for (const path of parts) await read(it, path);
    expect((await it.state()).logs.main.acked).toBe(0);
    const { batch } = await read(it, first);
    const { acked } = (await it.state()).logs.main;
    expect(acked).toBeGreaterThan(batch.chunk.endOffset);
    expect(await end(it)).toEqual([]);
  });

  it('goes on after a normal turn too, where the parts leave no room to repeat it', async () => {
    const it = await mainChat();
    await readAll(it, await end(it));
    await it.prompt(inMain('w'.repeat(400_000)));
    const files = await end(it);
    expect(files.length).toBeGreaterThan(MAX_FILES);
    for (const path of files) await read(it, path);
    await it.prompt(inMain('after'));
    const next = await end(it);
    expect(await readAll(it, next.slice(-1))).toEqual([inMain('after')]);
  });

  it('comes again, whole, where one of its files was not opened', async () => {
    const it = await mainChat(inMain('v'.repeat(400_000)));
    const files = await end(it);
    for (const path of files.slice(0, -1)) await read(it, path);
    await it.prompt(inMain('after'));
    const again = await end(it);
    expect(again).toHaveLength(files.length);
    for (const path of again) await read(it, path);
    await it.prompt(inMain('more'));
    expect(await readAll(it, await end(it))).toEqual(
      expect.arrayContaining([inMain('after'), inMain('more')]),
    );
  });

  it('is given up where its first file is never opened', async () => {
    const it = await mainChat();
    for (let i = 0; i < MAX_UNOPENED; i += 1) {
      await it.prompt(inMain('u'.repeat(20_000)));
      await it.prompt(inMain('u'.repeat(20_000)));
      const files = await end(it);
      await read(it, files[files.length - 1]);
    }
    await it.prompt(inMain('last'));
    expect(await it.stop('last')).toEqual([
      filled(TEMPLATES.sharingOutboxStopped, { name: A.displayName }),
    ]);
  });

  it('goes on where Claude leaves out what is there already', async () => {
    const it = await mainChat(inMain('t'.repeat(20_000)));
    await readAll(it, await end(it));
    for (let i = 0; i <= MAX_UNOPENED; i += 1) {
      const said = inMain(`${String(i)} ${'u'.repeat(20_000)}`);
      await it.prompt(said);
      const files = await end(it);
      expect(files.length).toBeGreaterThan(1);
      expect(await readAll(it, files.slice(-1))).toEqual([said]);
    }
  });

  it('counts afresh with a new log', async () => {
    const it = await mainChat();
    for (let i = 0; i < MAX_UNOPENED; i += 1) {
      await end(it);
      await it.prompt(inMain('more'));
    }
    await rm(join(it.jeevesDir, A.plugin, `${SESSION_ID}.project.jsonl`));
    await it.prompt(inMain('new'));
    expect(await readAll(it, await end(it))).toEqual([inMain('new')]);
  });

  it('starts anew with a log that does', async () => {
    const it = await mainChat();
    await it.prompt(inMain('t'.repeat(5_000)));
    await readAll(it, await end(it));
    await it.prompt(inMain('old'));
    await readAll(it, await end(it));
    await rm(join(it.jeevesDir, A.plugin, `${SESSION_ID}.project.jsonl`));
    // Longer than the old one was.
    const long = inMain('s'.repeat(10_000));
    await it.prompt(long);
    await it.prompt(inMain('new'));
    expect(await readAll(it, await end(it))).toEqual([long, inMain('new')]);
  });

  it('has every part of one message in the same turn, however many', async () => {
    const it = await mainChat(inMain('z'.repeat(400_000)));
    const files = await end(it);
    expect(files.length).toBeGreaterThan(MAX_FILES);
    // None that `Read` would cut, at 25,000 tokens.
    for (const path of files)
      expect((await readFile(path)).length).toBeLessThan(25_000);
    for (const path of files.slice(1)) await read(it, path);
    expect((await it.state()).logs.main.acked).toBe(0);
    await read(it, files[0]);
    expect(await end(it)).toEqual([]);
  });
});
