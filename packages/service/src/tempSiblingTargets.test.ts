import fs from 'node:fs';
import path from 'node:path';

import { SERVER_CATALOG } from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import {
  at,
  NOT_FOUND,
  outcome,
  reach,
  send,
  TEMP,
  TEMP_DIR,
  useReachFixture,
} from './testing/tempSiblingWire.js';
import { adminSession } from './testing/wireCalls.js';

useReachFixture();

/** Every catalog entry that takes a browse path as `*`. */
const WILDCARD = SERVER_CATALOG.entries.filter((e) => e.path.endsWith('/*'));

/** The entries that make what their `*` names. */
const CREATORS = new Set(['fileCreate', 'fileUpload', 'directoryCreate']);

/** A body each entry's schema accepts, so the request reaches its handler. */
const BODIES: Record<string, object | Buffer> = {
  fileWrite: { content: 'x' },
  fileEdit: {
    edits: [{ oldText: 'a', newText: 'b' }],
    expectedSha256: 'ab'.repeat(32),
  },
  fileMutate: { action: 'toggle-checkbox', index: 0, checked: true },
  fileCreate: { content: 'x' },
  fileUpload: Buffer.from('x'),
  pathDelete: { userConfirmed: true },
  pathCopy: { destination: '/x' },
  pathMove: { destination: '/x', userConfirmed: true },
  pathRename: { name: 'other.md', userConfirmed: true },
  // A replace link names an existing file: 404, as any target.
  uploadLink: { mode: 'replace' },
};

const urlOf = (entry: { path: string }, rel: string) =>
  entry.path.replace('*', at(rel));

describe('a temporary sibling as the target of a request', () => {
  it.each(WILDCARD.filter((e) => !CREATORS.has(e.name)))(
    '$name answers 404 for it, and for a path inside one',
    {
      meta: {
        harm: 'secrets',
        catches:
          'A file that is still being written, such as the config, can be read under its temporary name.',
      },
    },
    async (entry) => {
      for (const rel of [TEMP, `box/${TEMP_DIR}`, `box/${TEMP_DIR}/inner.md`]) {
        const reply = await send(
          entry.method,
          urlOf(entry, rel),
          adminSession(),
          BODIES[entry.name],
        );
        expect([rel, ...outcome(reply)]).toEqual([rel, ...NOT_FOUND]);
      }
      expect(fs.readFileSync(path.join(reach.folder, TEMP), 'utf8')).toBe(
        '# Secret draft\n',
      );
      expect(
        fs.existsSync(path.join(reach.folder, 'box', TEMP_DIR, 'inner.md')),
      ).toBe(true);
    },
  );
});
