import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { SESSION_ID } from '../../test/hookInputs.js';
import {
  A,
  type SharingSession,
  sharingSession,
} from '../../test/sharingSession.js';
import type { HookEnv } from '../settings.js';

let session: SharingSession | undefined;
afterEach(async () => {
  await session?.remove();
  session = undefined;
});

/** This machine sends by itself. */
const SENDS = {
  JEEVES_SHARE_TRANSCRIPTS: 'true',
  JEEVES_TRANSCRIPT_PROJECTS: '/home/ann/**',
};
const LOCAL: HookEnv = { ...SENDS, CLAUDE_PLUGIN_OPTION_MCP_KEY: 'key-1' };
const CLOUD: HookEnv = { ...SENDS, CLAUDE_CODE_REMOTE: 'true' };

const started = async (env: HookEnv) => {
  session = await sharingSession([A], env);
  await session.start();
  return session;
};

/** Whether this machine's own setting stands in for the person's choice. */
const always = async (it: SharingSession) =>
  (await it.file())?.instances[A.plugin].always;

describe("this machine's own setting", () => {
  it.each<[string, HookEnv, boolean]>([
    ['with a key', LOCAL, true],
    ['without one', SENDS, false],
    ['in a cloud session, whose proxy may add one', CLOUD, true],
  ])('counts as always where it can send: %s', async (_, env, expected) => {
    expect(await always(await started(env))).toBe(expected);
  });

  it("doesn't where it came after the session began", async () => {
    const it = await started({});
    it.env(LOCAL);
    await it.start('resume');
    expect(await always(it)).toBe(false);
  });

  it.each<[string, (it: SharingSession) => Promise<unknown>]>([
    ['at its next start', (it) => it.start('resume')],
    [
      'at the next answer',
      (it) => it.answer(A, { sharing: 'ask', level: null }),
    ],
  ])(
    "doesn't in a cloud session that had a pass, which goes back to no key: %s",
    async (_, next) => {
      const it = await started(CLOUD);
      const file = join(it.jeevesDir, A.plugin, `${SESSION_ID}.json`);
      const state = JSON.parse(await readFile(file, 'utf8')) as object;
      const pass = { pass: 'pass-1', expiresAt: '2026-01-01T00:00:00.000Z' };
      await writeFile(file, JSON.stringify({ ...state, sending: { pass } }));
      await next(it);
      expect(await always(it)).toBe(false);
    },
  );
});
