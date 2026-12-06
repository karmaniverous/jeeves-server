/**
 * A temporary sibling's name is reserved (Decision 118), through the real app: `fileCreate`, `fileUpload` and `directoryCreate` with such a name, and a copy, move or rename to one, answer 400 and change nothing, for every caller and in any case; a parked `keep-` name is free; a destination folder that is a temporary sibling answers 404.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  at,
  NOT_FOUND,
  outcome,
  reach,
  RESERVED,
  send,
  TEMP,
  TEMP_DIR,
  useReachFixture,
} from './testing/tempSiblingWire.js';
import {
  ADMIN_BEARER,
  adminSession,
  MACHINE_KEY,
} from './testing/wireCalls.js';

useReachFixture();

describe('a temporary sibling as the name of a new entry', () => {
  it.each([
    ['fileCreate', 'POST', 'create-file', { content: 'x' }],
    ['fileUpload', 'PUT', 'upload', Buffer.from('x')],
    ['directoryCreate', 'POST', 'create-directory', undefined],
  ] as const)(
    '%s answers 400 and makes nothing',
    async (_name, method, route, payload) => {
      const name = '.new.md.jeeves-tmp-abc123';
      for (const caller of [adminSession(), MACHINE_KEY, ADMIN_BEARER]) {
        const reply = await send(
          method,
          `/api/${route}/${at(name)}`,
          caller,
          payload,
        );
        expect(outcome(reply)).toEqual(RESERVED);
      }
      expect(fs.existsSync(path.join(reach.folder, name))).toBe(false);
      // A parked name is no temporary sibling's.
      const parked = await send(
        method,
        `/api/${route}/${at('.new.md.jeeves-tmp-keep-abc123')}`,
        adminSession(),
        payload,
      );
      expect(parked.status).toBe(200);
    },
  );

  it.each([
    ['pathCopy', 'copy'],
    ['pathMove', 'move'],
  ])('%s answers 400 for it as the new name', async (_name, route) => {
    const reply = await send(
      'POST',
      `/api/${route}/${at('note.md')}`,
      ADMIN_BEARER,
      {
        destination: `/${at('dest')}`,
        name: TEMP,
        userConfirmed: true,
      },
    );
    expect(outcome(reply)).toEqual(RESERVED);
    expect(fs.readdirSync(path.join(reach.folder, 'dest'))).toEqual([]);
    expect(fs.existsSync(path.join(reach.folder, 'note.md'))).toBe(true);
  });

  it('pathRename answers 400 for it, in any case', async () => {
    for (const name of [TEMP, '.X.JEEVES-TMP-AB12']) {
      const reply = await send(
        'POST',
        `/api/rename/${at('box/a.md')}`,
        adminSession(),
        { name, userConfirmed: true },
      );
      expect(outcome(reply)).toEqual(RESERVED);
    }
    expect(fs.existsSync(path.join(reach.folder, 'box', 'a.md'))).toBe(true);
  });

  it('answers 404 for a destination folder that is one', async () => {
    const reply = await send(
      'POST',
      `/api/copy/${at('note.md')}`,
      adminSession(),
      {
        destination: `/${at(`box/${TEMP_DIR}`)}`,
      },
    );
    expect(outcome(reply)).toEqual(NOT_FOUND);
    expect(fs.readdirSync(path.join(reach.folder, 'box', TEMP_DIR))).toEqual([
      'inner.md',
    ]);
  });
});
