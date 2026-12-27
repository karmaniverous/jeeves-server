/**
 * A person's settings as the Connect page shows and changes them (server spec 3.23, Design 5), against the real sharing file.
 */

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
import { askOrSet, sharingOf } from './sharing.js';
import { forgetSharingFiles, sharingFile } from './sharingFile.js';

const T0 = Date.parse('2026-12-27T10:00:00.000Z');
const DAY = 86_400_000;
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
const at = (session: string, project?: string) =>
  sharingOf(config, ANN, { session, project }, T0);

/** Both have project `p` and session `s` turned off. */
const bothOff = (): void => {
  for (const who of [ANN, BOB]) {
    ask(who, { project: 'p', set: { level: 'project', sharing: 'off' } });
    ask(who, { session: 's', set: { level: 'session', sharing: 'off' } });
  }
};

describe('settingsOf', () => {
  it("lists only the person's own, the last active first, without sessions that have no setting", () => {
    expect(own()).toEqual({ sharing: 'ask', projects: [], sessions: [] });
    const on = { level: 'session', sharing: 'on' } as const;
    ask(ANN, { session: 'old', set: on }, T0 - DAY);
    ask(ANN, { session: 'new', set: on });
    ask(ANN, { session: 'open' });
    ask(BOB, { session: 'theirs', set: on });
    ask(BOB, { project: 'p', set: { level: 'project', sharing: 'on' } });
    expect(own()).toEqual({
      sharing: 'ask',
      projects: [],
      sessions: [
        { id: 'new', sharing: 'on', lastActive: '2026-12-27' },
        { id: 'old', sharing: 'on', lastActive: '2026-12-26' },
      ],
    });
    expect(own(BOB).projects).toEqual([{ id: 'p', sharing: 'on' }]);
  });
});

describe('changeSettings', () => {
  it.each(['on', 'off', 'ask'] as const)(
    "sets the person's own to %s, which every session then follows",
    (sharing) => {
      const set = { level: 'person', sharing } as const;
      expect(changeSettings(config, ANN, { set }, T0).sharing).toBe(sharing);
      expect(at('any')).toBe(sharing);
      expect(own(BOB).sharing).toBe('ask');
    },
  );

  it('changes nothing to on, and says denied, where nothing files transcripts', () => {
    config.events = {};
    const set = { level: 'person', sharing: 'on' } as const;
    expect(changeSettings(config, ANN, { set }, T0).sharing).toBe('denied');
    config.events = {
      [TRANSCRIPT_ROUTE]: { cmd: 'drain', schema: {}, insiders: true },
    };
    expect(own().sharing).toBe('ask');
  });

  it('clears that project alone', () => {
    bothOff();
    ask(ANN, { project: 'q', set: { level: 'project', sharing: 'on' } });
    const set = { level: 'project', id: 'p', sharing: null } as const;
    expect(changeSettings(config, ANN, { set }, T0)).toEqual({
      sharing: 'ask',
      projects: [{ id: 'q', sharing: 'on' }],
      sessions: [{ id: 's', sharing: 'off', lastActive: '2026-12-27' }],
    });
    expect(own(BOB).projects).toHaveLength(1);
  });

  it("clears a session, and nobody else's", () => {
    bothOff();
    const set = { level: 'session', id: 's', sharing: null } as const;
    expect(changeSettings(config, ANN, { set }, T0)).toEqual({
      sharing: 'ask',
      projects: [{ id: 'p', sharing: 'off' }],
      sessions: [],
    });
    expect(own(BOB).sessions).toHaveLength(1);
    // Nothing is left of it in the file either.
    expect(sharingFile(config, T0).sessions).toMatchObject([{ insider: BOB }]);
  });

  it('has a cleared session follow the one that started it again', () => {
    ask(ANN, { session: 'top', set: { level: 'session', sharing: 'on' } });
    ask(ANN, {
      session: 'child',
      parent: 'top',
      set: { level: 'session', sharing: 'off' },
    });
    expect(at('child')).toBe('off');
    const set = { level: 'session', id: 'child', sharing: null } as const;
    changeSettings(config, ANN, { set }, T0);
    expect(at('child')).toBe('on');
  });
});
