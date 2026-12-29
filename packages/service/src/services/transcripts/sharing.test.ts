import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { SharingBody } from '@karmaniverous/jeeves-server-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  INSIDER_EMAIL as ANN,
  makeRuntimeConfig,
} from '../../testing/authFixture.js';
import { TRANSCRIPT_ROUTE } from './allowed.js';
import { askOrSet, sharingOf } from './sharing.js';
import { forgetSharingFiles, sharingPathOf } from './sharingFile.js';

const T0 = Date.parse('2026-12-27T10:00:00.000Z');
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
  ({ level, sharing }) satisfies SharingBody['set'];

/** The state of one of Ann's sessions as a chunk arrives. */
const at = (session: string, now = T0, project?: string) =>
  sharingOf(config, ANN, { session, project }, now);

describe('askOrSet', () => {
  it(
    'remembers it over a restart',
    {
      meta: {
        harm: 'access',
        catches: "A person's no is forgotten when the server restarts.",
      },
    },
    () => {
      ask({ session: 'a', set: set('session', 'off') });
      forgetSharingFiles();
      expect(ask({ session: 'a' })).toMatchObject({
        sharing: 'off',
        level: 'session',
      });
    },
  );

  it(
    'changes nothing when the file cannot be written',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A change to the saving of conversations was not kept, and the answer says that it was.',
      },
    },
    () => {
      ask({ session: 'a', set: set('session', 'off') });
      fs.rmSync(file);
      fs.mkdirSync(file);
      expect(() => ask({ session: 'a', set: set('session', 'on') })).toThrow();
      expect(at('a')).toBe('off');
    },
  );
});

describe('a damaged sharing file', () => {
  it.each([
    ['no JSON', '{'],
    ['another shape', '{"v":2}'],
  ])(
    'stops every use, and is left as it is (%s)',
    {
      meta: {
        harm: 'access',
        catches:
          'A damaged settings file switches the saving of conversations on for everybody.',
      },
    },
    (_name, text) => {
      fs.writeFileSync(file, text);
      expect(() => ask({ session: 'a' })).toThrow('is damaged');
      expect(() => at('a')).toThrow('is damaged');
      expect(fs.readFileSync(file, 'utf8')).toBe(text);
    },
  );

  it(
    'stops every use when it cannot be read',
    {
      meta: {
        harm: 'access',
        catches:
          'An unreadable settings file switches the saving of conversations on for everybody.',
      },
    },
    () => {
      fs.mkdirSync(file);
      expect(() => at('a')).toThrow('EISDIR');
    },
  );
});
