import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { hookInputs } from '../../test/hookInputs.js';
import { claude, text, user } from '../../test/logRows.js';
import { sendingSession } from '../../test/sendingSession.js';
import { A } from '../../test/sharingSession.js';
import { readTailWith } from './reply.js';

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'jeeves-reply-'));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** Whether a log with these rows is waited on for this reply, and what comes. */
const read = async (rows: object[], reply: string | undefined) => {
  const path = join(dir, 'log.jsonl');
  await writeFile(path, rows.map((row) => `${JSON.stringify(row)}\n`).join(''));
  const started = Date.now();
  const lines = await readTailWith(path, 0, reply, started + 350);
  return { waited: Date.now() - started >= 200, rows: lines?.length };
};

describe('readTailWith', () => {
  it.each<[string, object[], string | undefined]>([
    ['the reply is there', [claude([text('Done.')])], 'Done.\n'],
    ['its last part is there', [claude([text('two')])], 'one\n\ntwo'],
    ['no reply is known', [user('Done.')], undefined],
  ])('reads at once where %s', async (_, rows, reply) => {
    expect(await read(rows, reply)).toEqual({ waited: false, rows: 1 });
  });

  it.each<[string, object[]]>([
    ['nothing of Claude', [user([text('Done.')])]],
    ['an earlier message', [claude([text('First.')])]],
    [
      'an empty text and a tool call',
      [claude([text(''), { type: 'tool_use' }])],
    ],
  ])('waits, and then gives what is there, with %s', async (_, rows) => {
    expect(await read(rows, 'Done.')).toEqual({ waited: true, rows: 1 });
  });

  it('does not wait for a log that is gone', async () => {
    const path = join(dir, 'gone.jsonl');
    expect(await readTailWith(path, 0, 'Done.', Infinity)).toBeNull();
  });
});

describe('while the hook waits for the reply', () => {
  it('a no of the person still holds', async () => {
    const it = await sendingSession();
    try {
      await it.start();
      await it.answer(A, { sharing: 'on', level: 'session' });
      await it.say('one');
      const sending = it.hook(A, 'stop', hookInputs.stop);
      await sleep(300);
      await it.choose(A, { sharing: 'off', level: 'session' });
      await sending;
      expect(it.sent()).toEqual([]);
    } finally {
      await it.remove();
    }
  });
});
