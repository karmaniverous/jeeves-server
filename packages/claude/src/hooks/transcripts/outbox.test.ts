import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { SESSION_ID } from '../../test/hookInputs.js';
import {
  call,
  end,
  inMain,
  mainChat,
  ON,
  project,
  sendAll,
} from '../../test/outboxSession.js';
import { A, B } from '../../test/sharingSession.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a project's main chat that the hooks are shut off in", () => {
  it(
    'sends nothing that was said before saving goes on again',
    {
      meta: {
        harm: 'access',
        catches:
          'What was said in a main chat while saving was off is handed to Claude to send.',
      },
    },
    async () => {
      const it = await mainChat();
      const file = join(it.jeevesDir, A.plugin, `${SESSION_ID}.json`);
      const { sending, ...state } = await it.state();
      const paused = { ...sending, paused: true };
      await writeFile(file, JSON.stringify({ ...state, sending: paused }));
      expect(await end(it)).toEqual([]);
    },
  );

  it(
    'gives again what did not arrive, with what was said since',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A part of a main chat that did not arrive is never given to Claude again.',
      },
    },
    async () => {
      const it = await mainChat();
      const [path] = await end(it);
      await call(it, path, {}, { stored: false, sharing: 'off' });
      await it.prompt(inMain('two'));
      expect(await sendAll(it, await end(it))).toEqual([
        inMain('one'),
        inMain('two'),
      ]);
    },
  );

  it(
    'is sent for the chosen instance alone',
    {
      meta: {
        harm: 'access',
        catches:
          'A main chat is also given to an instance that was not chosen.',
      },
    },
    async () => {
      const it = await project([A, B]);
      await it.prompt(inMain('one'));
      await it.answer(A, { sharing: 'on', level: 'person' });
      await it.choose(B, ON);
      const [a, b] = await it.stop('chosen');
      expect(a).toBeNull();
      expect(b).toContain(B.plugin);
    },
  );
});
