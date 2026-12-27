import { stat, utimes } from 'node:fs/promises';

import { afterEach, describe, expect, it } from 'vitest';

import { hookInputs } from '../../test/hookInputs.js';
import {
  A,
  B,
  jeevesFile,
  type Says,
  type SharingSession,
  sharingSession,
} from '../../test/sharingSession.js';
import {
  askOne,
  check,
  openQuestion,
  QUIETLY,
} from '../../test/sharingTexts.js';
import { QUIET_MS } from './connected.js';

const ON: Says = { sharing: 'on', level: 'person' };
const OFF: Says = { sharing: 'off', level: 'person' };
const ASK: Says = { sharing: 'ask' };

let session: SharingSession | undefined;
afterEach(async () => {
  await session?.remove();
  session = undefined;
});

const open = async (...args: Parameters<typeof sharingSession>) => {
  session = await sharingSession(...args);
  return session;
};

/** Started, on a person's computer. */
const started = async (...args: Parameters<typeof sharingSession>) => {
  const it = await open(...args);
  await it.start();
  return it;
};

describe('the end of a turn', () => {
  it('is held once for the checks, by one plugin alone', async () => {
    const it = await started([A, B]);
    await it.answer(A, ON);
    expect(await it.stop('1')).toEqual([check(B), null]);
    expect(await it.stop('1', true)).toEqual([null, null]);
    expect(await it.stop('2')).toEqual([null, null]);
  });

  it('then leaves out an instance that never answered', async () => {
    const it = await started([A, B]);
    await it.answer(A, ON);
    await it.stop('1');
    expect((await it.file())?.chosen).toBeNull();
    await it.stop('1', true);
    expect((await it.file())?.chosen).toBe(A.plugin);
  });

  it('is held once more for a question that was not put', async () => {
    const it = await started();
    await it.stop('1');
    await it.answer(A, ASK);
    expect(await it.stop('1', true)).toEqual([openQuestion(askOne(A))]);
    expect(await it.stop('1', true)).toEqual([null]);
    expect(await it.stop('2')).toEqual([null]);
  });

  it('is not held for a question that a card put', async () => {
    const it = await started();
    await it.answer(A, ASK);
    await it.hook(A, 'pre-tool-use', hookInputs.preToolUseGrep, {
      tool_name: 'AskUserQuestion',
      tool_input: { question: `Save to ${A.displayName}?` },
    });
    expect(await it.stop('1')).toEqual([null]);
  });

  it('is not held once it is settled', async () => {
    const it = await started();
    await it.answer(A, OFF);
    expect(await it.stop('1')).toEqual([null]);
  });

  it('is never held where nobody is there', async () => {
    const it = await started([A], { CLAUDE_CODE_SESSION_ATTENDED: '0' });
    expect(await it.stop('1')).toEqual([null]);
    await it.answer(A, ASK);
    expect(await it.stop('2')).toEqual([null]);
    expect((await it.file())?.chosen).toBeNull();
  });
});

describe('an instance that is not connected', () => {
  const stampFile = `${A.plugin}/not-connected`;

  it('is spoken of once: later sessions ask without a word', async () => {
    const it = await started();
    await it.stop('1');
    await it.stop('1', true);
    // Once a session, whatever the plugin's own claim says.
    const text = await it.start('resume');
    expect(text).toContain(check(A, QUIETLY));
  });

  it('is not one that nobody was there to sign in to', async () => {
    const it = await started([A], { CLAUDE_CODE_SESSION_ATTENDED: '0' });
    await it.stop('1');
    expect(await it.start('resume')).toContain(check(A));
  });

  it('holds no turn', async () => {
    const it = await open();
    await jeevesFile(it, stampFile);
    await it.start();
    expect(await it.stop('1')).toEqual([null]);
  });

  it('is spoken of again a week later', async () => {
    const it = await open();
    const stamp = await jeevesFile(it, stampFile);
    const old = new Date(Date.now() - QUIET_MS - 1000);
    await utimes(stamp, old, old);
    expect(await it.start()).toContain(check(A));
  });

  it('counts as connected once it answers', async () => {
    const it = await open();
    const stamp = await jeevesFile(it, stampFile);
    await it.start();
    await it.answer(A, ASK);
    await expect(stat(stamp)).rejects.toThrow('ENOENT');
  });
});
