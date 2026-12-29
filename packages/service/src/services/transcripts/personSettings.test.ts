import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { SharingBody } from '@karmaniverous/jeeves-server-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  INSIDER_EMAIL as ANN,
  makeRuntimeConfig,
} from '../../testing/authFixture.js';
import { TRANSCRIPT_ROUTE } from './allowed.js';
import { changeSettings, settingsOf } from './personSettings.js';
import { askOrSet } from './sharing.js';
import { forgetSharingFiles, sharingFile } from './sharingFile.js';

const T0 = Date.parse('2026-12-27T10:00:00.000Z');
const BOB = 'bob@example.com';

let dir: string;
let config: ReturnType<typeof makeRuntimeConfig>;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-'));
  config = makeRuntimeConfig({
    overrides: {
      eventQueuePath: path.join(dir, 'queue.jsonl'),
      events: {
        [TRANSCRIPT_ROUTE]: { cmd: 'drain', schema: {}, insiders: true },
      },
    },
  });
  config.resolvedInsiders.push({ ...config.resolvedInsiders[0], email: BOB });
  forgetSharingFiles();
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const ask = (who: string, body: SharingBody, now = T0) =>
  askOrSet(config, who, body, now);
const own = (who = ANN) => settingsOf(config, who, T0);

/** Both have project `p` and session `s` turned off. */
const bothOff = (): void => {
  for (const who of [ANN, BOB]) {
    ask(who, { project: 'p', set: { level: 'project', sharing: 'off' } });
    ask(who, { session: 's', set: { level: 'session', sharing: 'off' } });
  }
};

describe('changeSettings', () => {
  it(
    "clears a session, and nobody else's",
    {
      meta: {
        harm: 'access',
        catches: "Clearing one's own setting also clears somebody else's no.",
      },
    },
    () => {
      bothOff();
      const set = { level: 'session', id: 's', sharing: null } as const;
      expect(changeSettings(config, ANN, { set }, T0)).toEqual({
        sharing: 'ask',
        projects: [{ id: 'p', sharing: 'off' }],
        sessions: [],
      });
      expect(own(BOB).sessions).toHaveLength(1);
      // Nothing is left of it in the file either.
      expect(sharingFile(config, T0).sessions).toMatchObject([
        { insider: BOB },
      ]);
    },
  );
});
