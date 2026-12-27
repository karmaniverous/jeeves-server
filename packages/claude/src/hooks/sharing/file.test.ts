import { readdir, readFile, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { hookInputs, SESSION_ID } from '../../test/hookInputs.js';
import {
  A,
  B,
  jeevesFile,
  type SharingSession,
  sharingSession,
} from '../../test/sharingSession.js';
import { IDLE_MS } from '../transcripts/catchUp.js';
import { KEEP_MS } from './file.js';

let session: SharingSession | undefined;
afterEach(async () => {
  await session?.remove();
  session = undefined;
});

describe('the file the plugins share', () => {
  it('keeps what a later version of a plugin wrote', async () => {
    session = await sharingSession([A, B]);
    await session.start();
    const path = join(session.jeevesDir, 'sessions', `${SESSION_ID}.json`);
    const read = async () =>
      JSON.parse(await readFile(path, 'utf8')) as {
        instances: Record<string, object>;
      };
    const file = await read();
    file.instances[A.plugin] = { ...file.instances[A.plugin], later: 1 };
    await writeFile(path, JSON.stringify({ ...file, later: 2 }));
    await session.answer(A, { sharing: 'on', level: 'person' });
    expect(await read()).toMatchObject({
      later: 2,
      instances: { [A.plugin]: { later: 1, answer: { sharing: 'on' } } },
    });
  });

  it('is left alone, and nothing asked, when it is of a version not known', async () => {
    session = await sharingSession();
    const path = await jeevesFile(
      session,
      `sessions/${SESSION_ID}.json`,
      '{"v":2}',
    );
    expect(await session.start()).not.toContain('server_sharing');
    expect(await session.answer(A, { sharing: 'ask' })).toBeNull();
    // What the same hooks do besides goes on.
    const link = `${A.publicUrl}/browse/j/notes.md`;
    expect((await session.prompt(link))[0]).toContain(link);
    expect(
      await session.hook(A, 'pre-tool-use', hookInputs.preToolUseGrep),
    ).not.toBeNull();
    const card = { tool_name: 'AskUserQuestion' };
    expect(
      await session.hook(A, 'pre-tool-use', hookInputs.preToolUseGrep, card),
    ).toBeNull();
    expect(await readFile(path, 'utf8')).toBe('{"v":2}');
  });

  it('is waited for no longer than its lock allows', async () => {
    session = await sharingSession();
    await jeevesFile(session, `sessions/${SESSION_ID}.lock`);
    expect(await session.start()).toContain('server_sharing');
    expect(await session.file()).toBeNull();
  });

  it('goes long after its last change; what a dead hook left, soon', async () => {
    session = await sharingSession();
    const aged = async (name: string, ms: number) => {
      const path = await jeevesFile(session!, `sessions/${name}`);
      const at = new Date(Date.now() - ms);
      await utimes(path, at, at);
    };
    await aged('old.json', KEEP_MS + 60_000);
    await aged('kept.json', KEEP_MS - 60_000);
    await aged('old.lock', IDLE_MS + 60_000);
    await aged('kept.lock', 0);
    await aged('notes.txt', KEEP_MS + 60_000);
    await session.hook(A, 'session-catch-up', hookInputs.sessionStart);
    expect((await readdir(join(session.jeevesDir, 'sessions'))).sort()).toEqual(
      ['kept.json', 'kept.lock', 'notes.txt'],
    );
  });
});
