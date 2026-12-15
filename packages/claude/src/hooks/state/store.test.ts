import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type StateFile, stateFileSchema } from '../../contracts/stateFile.js';
import { type StatePaths, statePaths } from './paths.js';
import {
  amendState,
  countFailure,
  type NewSession,
  newState,
  otherSession,
  readState,
  UnreadableStateError,
  updateState,
  writeState,
} from './store.js';

const T0 = '2026-12-15T01:00:00.000Z';
const T1 = '2026-12-15T01:05:00.000Z';
const session: NewSession = {
  sessionId: 's-1',
  cwd: '/home/ann/work',
  decideShare: (cwd) => cwd.startsWith('/home/ann'),
};

let dir: string;
let paths: StatePaths;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'jeeves-store-'));
  paths = statePaths(join(dir, 'state'), 's-1');
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('newState', () => {
  it('records the session, its cwd and gate, and nothing else yet', () => {
    const state = newState(session, T0);
    expect(stateFileSchema.parse(state)).toEqual(state);
    expect(state).toMatchObject({
      sessionId: 's-1',
      cwd: '/home/ann/work',
      share: true,
      createdAt: T0,
      updatedAt: T0,
      claims: {},
      searched: false,
      ownNameSeen: false,
      logs: {},
    });
    expect(newState({ ...session, cwd: '/srv' }, T0).share).toBe(false);
  });
});

describe('readState and writeState', () => {
  it('reads no file as null', async () => {
    expect(await readState(paths.file)).toBeNull();
  });

  it('writes the file whole and leaves no temporary file', async () => {
    await mkdir(paths.folder, { recursive: true });
    const state = newState(session, T0);
    await writeState(paths.file, state);
    expect(await readState(paths.file)).toEqual(state);
    expect(await readdir(paths.folder)).toEqual(['s-1.json']);
  });

  it('removes its temporary file when the rename fails', async () => {
    await mkdir(join(paths.folder, 's-1.json', 'x'), { recursive: true });
    await expect(
      writeState(paths.file, newState(session, T0)),
    ).rejects.toThrow();
    expect(await readdir(paths.folder)).toEqual(['s-1.json']);
  });

  it.each([
    ['not JSON', 'not json'],
    [
      'of an unknown version',
      JSON.stringify({ ...newState(session, T0), v: 2 }),
    ],
  ])('refuses a file %s', async (_, text) => {
    await mkdir(paths.folder, { recursive: true });
    await writeFile(paths.file, text);
    await expect(readState(paths.file)).rejects.toThrow(UnreadableStateError);
  });

  it('passes on an error reading the file', async () => {
    await mkdir(paths.file, { recursive: true });
    await expect(readState(paths.file)).rejects.toThrow(/EISDIR/);
  });
});

describe('updateState', () => {
  it('creates the file when there is none, even when the change has nothing to do', async () => {
    const update = await updateState(paths, session, () => null, T0);
    expect(update).toMatchObject({ created: true, changed: false });
    expect(await readState(paths.file)).toEqual(newState(session, T0));
  });

  it('applies a change and stamps updatedAt', async () => {
    await updateState(paths, session, () => null, T0);
    const update = await updateState(
      paths,
      session,
      (state, created) => {
        expect(created).toBe(false);
        return { ...state, searched: true };
      },
      T1,
    );
    expect(update).toMatchObject({ created: false, changed: true });
    expect(await readState(paths.file)).toMatchObject({
      searched: true,
      createdAt: T0,
      updatedAt: T1,
    });
  });

  it('leaves the file alone when the change returns null', async () => {
    await updateState(paths, session, () => null, T0);
    const before = await readFile(paths.file, 'utf8');
    const update = await updateState(paths, session, () => null, T1);
    expect(update).toMatchObject({ created: false, changed: false });
    expect(await readFile(paths.file, 'utf8')).toBe(before);
  });

  it('keeps the gate decided when the file was created', async () => {
    await updateState(paths, session, () => null, T0);
    await updateState(
      paths,
      { ...session, decideShare: () => false },
      (state) => ({ ...state, searched: true }),
      T1,
    );
    expect((await readState(paths.file))?.share).toBe(true);
  });

  it('does nothing when the lock is held', async () => {
    await mkdir(paths.folder, { recursive: true });
    await writeFile(paths.lock, '');
    const update = await updateState(paths, session, () => null, T0, {
      waitMs: 0,
    });
    expect(update).toBeNull();
    expect(await readState(paths.file)).toBeNull();
  });

  it('keeps every change of hooks that overlap', async () => {
    await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        updateState(
          paths,
          session,
          (state) => ({
            ...state,
            logs: { ...state.logs, [`a${String(i)}`]: { path: 'p', acked: i } },
          }),
          T0,
        ),
      ),
    );
    expect(
      Object.keys((await readState(paths.file))?.logs ?? {}).sort(),
    ).toEqual(['a0', 'a1', 'a2', 'a3', 'a4']);
  });
});

describe('amendState', () => {
  it('changes an existing state and keeps its updatedAt', async () => {
    await updateState(paths, session, () => null, T0);
    expect(
      await amendState(paths, (state) => ({ ...state, searched: true })),
    ).toBe(true);
    expect(await readState(paths.file)).toMatchObject({
      searched: true,
      updatedAt: T0,
    });
  });

  it('creates no file, writes nothing for null, and gives up on a held lock', async () => {
    const searched = (state: StateFile) => ({ ...state, searched: true });
    expect(await amendState(paths, searched)).toBe(false);
    expect(await readState(paths.file)).toBeNull();
    await updateState(paths, session, () => null, T0);
    const before = await readFile(paths.file, 'utf8');
    expect(await amendState(paths, () => null)).toBe(false);
    await writeFile(paths.lock, '');
    expect(await amendState(paths, searched, { waitMs: 0 })).toBe(false);
    expect(await readFile(paths.file, 'utf8')).toBe(before);
  });
});

describe('countFailure', () => {
  it('counts a failure, since the notice too, with when and why', () => {
    const once = countFailure(newState(session, T0), 503, T0);
    const twice = countFailure(once, 'timeout', T1);
    expect(twice.failures).toEqual({
      count: 2,
      sinceNotice: 2,
      lastAt: T1,
      lastStatus: 'timeout',
    });
  });
});

describe('otherSession', () => {
  it('creates, if it must, a state that does not share', () => {
    const session = otherSession('s2', '/w');
    expect(newState(session, '2026-12-15T01:00:00.000Z')).toMatchObject({
      sessionId: 's2',
      cwd: '/w',
      share: false,
    });
  });
});
