import { stat, utimes } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { filled } from '../../test/filled.js';
import { AGENT_ID, hookInputs } from '../../test/hookInputs.js';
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
  UNATTENDED,
} from '../../test/sharingTexts.js';
import { TEMPLATES } from '../text.js';
import { QUIET_MS } from './connected.js';

const ON: Says = { sharing: 'on', level: 'person' };
const OFF: Says = { sharing: 'off', level: 'person' };
const ASK: Says = { sharing: 'ask' };

const NOTICE = filled(TEMPLATES.sharingOn, { name: A.displayName });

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
    await it.answer(A, ASK, { agent_id: AGENT_ID });
    await it.hook(A, 'pre-tool-use', hookInputs.preToolUseGrep, {
      tool_name: 'AskUserQuestion',
      tool_input: { question: `Save to ${A.displayName}?` },
    });
    await it.answer(A, ASK, { agent_id: AGENT_ID });
    expect(await it.stop('1')).toEqual([null]);
  });

  it('is not held for a question that the person answered', async () => {
    const it = await started([A, B]);
    await it.answer(A, ASK);
    await it.answer(B, ASK);
    // The second call failed: Claude says so itself.
    await it.choose(A, OFF);
    expect(await it.stop('1')).toEqual([null, null]);
  });

  it.each<[string, boolean, (string | null)[]]>([
    ['after it was held for that one', false, [check(B), null]],
    ['at once where that one is known not to answer', true, [NOTICE, null]],
  ])(
    'is held for a notice that waited for another instance, %s',
    async (_, known, first) => {
      const it = await open([A, B]);
      if (known) await jeevesFile(it, `${B.plugin}/not-connected`);
      await it.start();
      expect(await it.answer(A, { ...ON, tell: true })).toBeNull();
      expect(await it.stop('1')).toEqual(first);
      expect(await it.stop('1', true)).toEqual([known ? null : NOTICE, null]);
      expect(await it.stop('2')).toEqual([null, null]);
    },
  );

  it('is held for a question also after a notice', async () => {
    const it = await started([A], { CLAUDE_CODE_SESSION_ATTENDED: '' });
    const notice = { ...ON, tell: true };
    await it.answer(A, notice, { agent_id: AGENT_ID });
    expect(await it.stop('1')).toEqual([NOTICE]);
    await it.answer(A, ASK, { agent_id: AGENT_ID });
    expect(await it.stop('2')).toEqual([openQuestion(askOne(A))]);
  });

  it('is not held for a notice that was given', async () => {
    const it = await started();
    await it.answer(A, { ...ON, tell: true });
    expect(await it.stop('1')).toEqual([null]);
  });

  it('is not held for a notice when the person chose elsewhere', async () => {
    const it = await started([A, B]);
    await it.answer(A, { ...OFF, tell: true }, { agent_id: AGENT_ID });
    await it.answer(B, ASK);
    await it.choose(B, OFF);
    expect(await it.stop('1')).toEqual([null, null]);
  });

  it('is not held once it is settled, but for what comes later', async () => {
    const it = await started();
    await it.answer(A, OFF, { agent_id: AGENT_ID });
    expect(await it.stop('1')).toEqual([null]);
    await it.answer(A, { ...ON, tell: true }, { agent_id: AGENT_ID });
    expect(await it.stop('1', true)).toEqual([NOTICE]);
    await it.answer(A, ASK, { agent_id: AGENT_ID });
    expect(await it.stop('2')).toEqual([openQuestion(askOne(A))]);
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
    // Nor does Claude tell nobody how to.
    expect(await it.start('resume')).toContain(check(A, QUIETLY, UNATTENDED));
    await it.stop('1');
    it.env({ CLAUDE_CODE_SESSION_ATTENDED: '1' });
    expect(await it.start('resume')).toContain(check(A));
  });

  it('is not one that answered before', async () => {
    const it = await started();
    await it.answer(A, OFF);
    // It was connected: nothing about how to connect, nor a note that it isn't.
    expect(await it.start('resume')).toContain(check(A, QUIETLY));
    await it.stop('1');
    await expect(stat(join(it.jeevesDir, stampFile))).rejects.toThrow('ENOENT');
  });

  it('holds no turn', async () => {
    const it = await open();
    await jeevesFile(it, stampFile);
    await it.start();
    expect(await it.stop('1')).toEqual([null]);
  });

  it('is not put off for another week by the sessions between', async () => {
    const it = await open();
    const stamp = await jeevesFile(it, stampFile);
    const before = new Date(Date.now() - QUIET_MS / 2);
    await utimes(stamp, before, before);
    await it.start();
    await it.stop('1');
    expect((await stat(stamp)).mtimeMs).toBe(before.getTime());
  });

  it('is spoken of once also when the session is resumed', async () => {
    const it = await started();
    await it.stop('1');
    await it.stop('1', true);
    const stamp = await jeevesFile(it, stampFile);
    const old = new Date(Date.now() - QUIET_MS - 1000);
    await utimes(stamp, old, old);
    expect(await it.start('resume')).toContain(check(A));
    expect(await it.stop('2')).toEqual([null]);
    expect(await it.start('resume')).toContain(check(A, QUIETLY));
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
