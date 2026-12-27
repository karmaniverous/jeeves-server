/**
 * Asking and setting (server spec 3.23, Designs 5 to 7, 14 and 16) against the real sharing file: what an answer says, what is remembered over a restart, when the person is told, and that a damaged file stops everything instead of counting as empty.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { SharingBody } from '@karmaniverous/jeeves-server-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  INSIDER_EMAIL as ANN,
  makeRuntimeConfig,
  scopes,
} from '../../testing/authFixture.js';
import { TRANSCRIPT_ROUTE } from './allowed.js';
import { askOrSet, mayStillFile, sharingOf } from './sharing.js';
import {
  forgetSharingFiles,
  type SharingFile,
  sharingPathOf,
} from './sharingFile.js';

const T0 = Date.parse('2026-12-27T10:00:00.000Z');
const DAY = 86_400_000;
const ROUTE = { cmd: 'drain', schema: {}, insiders: true };

let dir: string;
let config: ReturnType<typeof makeRuntimeConfig>;
let file: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sharing-'));
  config = makeRuntimeConfig({
    overrides: {
      eventQueuePath: path.join(dir, 'queue.jsonl'),
      events: { [TRANSCRIPT_ROUTE]: ROUTE },
    },
  });
  file = sharingPathOf(config.eventQueuePath);
  forgetSharingFiles();
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Ask or set as Ann. */
const ask = (body: SharingBody, now = T0) => askOrSet(config, ANN, body, now);

/** Set one level. */
const set = (level: 'person' | 'project' | 'session', sharing: 'on' | 'off') =>
  ({ level, sharing }) as NonNullable<SharingBody['set']>;

/** The state of one of Ann's sessions as a chunk arrives. */
const at = (session: string, now = T0, project?: string) =>
  sharingOf(config, ANN, { session, project }, now);

const saved = () => JSON.parse(fs.readFileSync(file, 'utf8')) as SharingFile;

/** The operator denies Ann `/event`. */
const deny = () => {
  config.resolvedInsiders[0].scopes = {
    ...scopes(['/**']),
    explicitDeny: ['/event'],
  };
};

describe('askOrSet', () => {
  it('asks where nothing is set, and lets the sessions it starts wait', () => {
    expect(ask({ session: 'a' })).toEqual({
      sharing: 'ask',
      level: null,
      tell: false,
    });
    expect(ask({ session: 'b', parent: 'a' }).sharing).toBe('wait');
    expect(ask({ session: 'c', parent: 'b' }).sharing).toBe('wait');
  });

  it("carries the parent's answer to its children, and every later change", () => {
    ask({ session: 'a' });
    ask({ session: 'b', parent: 'a' });
    expect(ask({ session: 'a', set: set('session', 'on') })).toMatchObject({
      sharing: 'on',
      level: 'session',
    });
    expect(ask({ session: 'b' })).toMatchObject({
      sharing: 'on',
      level: 'parent',
    });
    ask({ session: 'a', set: set('session', 'off') });
    expect(at('b')).toBe('off');
  });

  it('keeps the parent named first, and none that is the session itself', () => {
    ask({ session: 'on', set: set('session', 'on') });
    ask({ session: 'off', set: set('session', 'off') });
    ask({ session: 'b', parent: 'off' });
    expect(ask({ session: 'b', parent: 'on' }).sharing).toBe('off');
    ask({ session: 'c', parent: 'c' });
    expect(saved().sessions.find((s) => s.session === 'c')).not.toHaveProperty(
      'parent',
    );
  });

  it("answers a project's setting for every session in it", () => {
    ask({ project: 'p', set: set('project', 'off') });
    expect(ask({ session: 'a', project: 'p' })).toMatchObject({
      sharing: 'off',
      level: 'project',
    });
    expect(ask({ project: 'p', set: set('project', 'on') })).toMatchObject({
      sharing: 'on',
      level: 'project',
    });
    expect(saved().projects).toHaveLength(1);
    expect(ask({ session: 'a', project: 'q' }).sharing).toBe('ask');
  });

  it("answers a person's setting without a session, whatever the project's is", () => {
    ask({ project: 'p', set: set('project', 'off') });
    expect(ask({ project: 'p', set: set('person', 'on') })).toMatchObject({
      sharing: 'on',
      level: 'person',
    });
  });

  it('keeps no entry for a session with nothing to remember', () => {
    ask({ set: set('person', 'on') });
    ask({ session: 'a' });
    expect(saved().sessions).toEqual([]);
    ask({ session: 'b', set: { level: 'person', sharing: 'ask' } });
    expect(saved().sessions).toHaveLength(1);
    ask({ session: 'b', set: set('person', 'on') });
    expect(saved().sessions).toEqual([]);
  });

  it("never touches another person's setting for the same project", () => {
    ask({ project: 'p', set: set('project', 'on') });
    const body = { project: 'p', set: set('project', 'off') };
    askOrSet(config, 'bob@example.com', body, T0);
    expect(at('a', T0, 'p')).toBe('on');
  });

  it('writes nothing when nothing changes', () => {
    ask({ session: 'a' });
    const write = vi.spyOn(fs, 'renameSync');
    ask({ session: 'a' });
    expect(write).not.toHaveBeenCalled();
  });

  it('remembers it over a restart', () => {
    ask({ session: 'a', set: set('session', 'off') });
    forgetSharingFiles();
    expect(ask({ session: 'a' })).toMatchObject({
      sharing: 'off',
      level: 'session',
    });
  });

  it('is denied where nothing files transcripts, or the operator says no', () => {
    config.events = { [TRANSCRIPT_ROUTE]: { ...ROUTE, insiders: false } };
    expect(ask({ session: 'a' })).toMatchObject({
      sharing: 'denied',
      level: null,
    });
    config.events = {};
    expect(ask({ session: 'a' }).sharing).toBe('denied');
    config.events = { [TRANSCRIPT_ROUTE]: ROUTE };
    expect(ask({ session: 'a' }).sharing).toBe('ask');
    deny();
    expect(ask({ session: 'a' }).sharing).toBe('denied');
  });

  it('remembers an off but no on from someone who may not send', () => {
    const { scopes: before } = config.resolvedInsiders[0];
    deny();
    ask({ session: 'a', set: set('session', 'on') });
    ask({ session: 'b', set: set('session', 'off') });
    config.resolvedInsiders[0].scopes = before;
    expect([at('a'), at('b')]).toEqual(['ask', 'off']);
  });

  it('changes nothing when the file cannot be written', () => {
    ask({ session: 'a', set: set('session', 'off') });
    fs.rmSync(file);
    fs.mkdirSync(file);
    expect(() => ask({ session: 'a', set: set('session', 'on') })).toThrow();
    expect(at('a')).toBe('off');
  });
});

describe('tell', () => {
  /** Ann's setting, as if set before anyone was told of it. */
  const already = (sharing: 'on' | 'off') => {
    fs.writeFileSync(
      file,
      JSON.stringify({
        v: 1,
        people: [{ insider: ANN, sharing }],
        projects: [],
        sessions: [],
      }),
    );
    forgetSharingFiles();
  };

  it('tells the person of their own setting once, not once per session', () => {
    already('on');
    expect(ask({ session: 'a' }).tell).toBe(true);
    expect(ask({ session: 'a' }).tell).toBe(false);
    expect(ask({ session: 'b' }).tell).toBe(false);
  });

  it('never tells of what they set themselves, just now or later', () => {
    expect(ask({ set: set('person', 'off') }).tell).toBe(false);
    expect(ask({ session: 'a' }).tell).toBe(false);
    expect(ask({ session: 'a', set: set('session', 'on') }).tell).toBe(false);
    expect(ask({ session: 'a' }).tell).toBe(false);
  });

  it('tells again when the operator changes it, each way', () => {
    ask({ set: set('person', 'on') });
    const { scopes: before } = config.resolvedInsiders[0];
    deny();
    expect(ask({ session: 'a' }).tell).toBe(true);
    expect(ask({ session: 'a' }).tell).toBe(false);
    config.resolvedInsiders[0].scopes = before;
    expect(ask({ session: 'a' }).tell).toBe(true);
  });

  it('leaves the telling to a later session where nobody is there', () => {
    deny();
    const alone = { session: 'a', unattended: true };
    expect(ask(alone).tell).toBe(false);
    expect(ask({ ...alone, blocked: true }).tell).toBe(false);
    expect(ask({ session: 'b' }).tell).toBe(true);
    expect(ask({ session: 'b', blocked: true }).tell).toBe(true);
  });

  it('tells of a blocked network once a week', () => {
    const blocked = { session: 'a', blocked: true };
    expect(ask(blocked).tell).toBe(true);
    expect(ask(blocked, T0 + 7 * DAY - 1).tell).toBe(false);
    expect(ask(blocked, T0 + 7 * DAY).tell).toBe(true);
  });
});

describe('sharingOf', () => {
  it("counts a session's chunk as activity, written once a day", () => {
    ask({ session: 'a', set: set('session', 'on') });
    const write = vi.spyOn(fs, 'renameSync');
    expect(at('a', T0 + 1000)).toBe('on');
    expect(write).not.toHaveBeenCalled();
    for (let day = 60; day <= 180; day += 60)
      expect(at('a', T0 + day * DAY)).toBe('on');
    expect(write).toHaveBeenCalledTimes(3);
    expect(saved().sessions).toMatchObject([{ day: '2027-06-25' }]);
    expect(at('a', T0 + 270 * DAY)).toBe('ask');
  });

  it('still answers when the day cannot be written', () => {
    ask({ session: 'a', set: set('session', 'on') });
    vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw new Error('disk full');
    });
    const report = vi.spyOn(console, 'error').mockReturnValue(undefined);
    expect(at('a', T0 + DAY)).toBe('on');
    expect(report).toHaveBeenCalledOnce();
  });

  it("follows the project the sender's pass names", () => {
    ask({ project: 'p', set: set('project', 'on') });
    expect([at('a', T0, 'p'), at('a')]).toEqual(['on', 'ask']);
  });
});

describe('mayStillFile', () => {
  const queued = { insider: ANN, session: 'a', project: 'p' };

  it('says no only once sharing is off', () => {
    expect(mayStillFile(config, queued, T0)).toBe(true);
    ask({ project: 'p', set: set('project', 'off') });
    expect(mayStillFile(config, queued, T0)).toBe(false);
  });
});

describe('a damaged sharing file', () => {
  it.each([
    ['no JSON', '{'],
    ['another shape', '{"v":2}'],
  ])('stops every use, and is left as it is (%s)', (_name, text) => {
    fs.writeFileSync(file, text);
    expect(() => ask({ session: 'a' })).toThrow('is damaged');
    expect(() => at('a')).toThrow('is damaged');
    expect(fs.readFileSync(file, 'utf8')).toBe(text);
  });

  it('stops every use when it cannot be read', () => {
    fs.mkdirSync(file);
    expect(() => at('a')).toThrow('EISDIR');
  });
});
