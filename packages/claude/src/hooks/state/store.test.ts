import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type StatePaths, statePaths } from './paths.js';
import { type NewSession, readState, updateState } from './store.js';

const T0 = '2026-12-15T01:00:00.000Z';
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

describe('updateState', () => {
  it(
    'keeps every change of hooks that overlap',
    {
      meta: {
        harm: 'data-loss',
        catches:
          "Two hooks that run at once overwrite each other's state, so what one recorded is lost.",
      },
    },
    async () => {
      await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          updateState(
            paths,
            session,
            (state) => ({
              ...state,
              logs: {
                ...state.logs,
                [`a${String(i)}`]: { path: 'p', acked: i },
              },
            }),
            T0,
          ),
        ),
      );
      expect(
        Object.keys((await readState(paths.file))?.logs ?? {}).sort(),
      ).toEqual(['a0', 'a1', 'a2', 'a3', 'a4']);
    },
  );
});
