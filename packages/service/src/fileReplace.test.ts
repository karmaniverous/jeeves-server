import { describe, expect, it } from 'vitest';

import {
  at,
  eventsOf,
  OLD,
  OLD_SHA,
  onDisk,
  upload,
  useUploadFixture,
} from './testing/uploadWire.js';
import { adminSession } from './testing/wireCalls.js';
import { sha256Of } from './util/fileSha256.js';

useUploadFixture();

const NEW = Buffer.from('replaced\n');

/** The admin session plus an `If-Match` header. */
const ifMatch = (value: string) => ({ ...adminSession(), 'if-match': value });

describe('fileUpload replace', () => {
  it(
    'refuses a replace without a precondition (400), writing nothing',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'An upload replaces a file without naming the version it replaces.',
      },
    },
    async () => {
      const reply = await upload('old.bin?replace=1', NEW);
      expect([reply.status, reply.code]).toEqual([
        400,
        'SERVER_INVALID_REQUEST',
      ]);
      expect(reply.body.message).toContain(
        'If-Match: <sha256> or expectedSha256',
      );
      expect(onDisk('old.bin')).toEqual(OLD);
    },
  );

  it(
    'refuses a stale hash with 409, writing and logging nothing',
    {
      meta: {
        harm: 'data-loss',
        catches: 'An upload overwrites what somebody changed meanwhile.',
      },
    },
    async () => {
      const reply = await upload(
        'old.bin?replace=1',
        NEW,
        ifMatch(sha256Of('something else')),
      );
      expect([reply.status, reply.code]).toEqual([409, 'SERVER_CONFLICT']);
      expect(onDisk('old.bin')).toEqual(OLD);
      expect(await eventsOf('file_replaced')).toEqual([]);
    },
  );

  it(
    'still never overwrites without replace, whatever If-Match says',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'An upload that was not meant to replace anything overwrites a file.',
      },
    },
    async () => {
      const reply = await upload('old.bin', NEW, ifMatch(OLD_SHA));
      expect([reply.status, reply.code]).toEqual([409, 'SERVER_CONFLICT']);
      expect(onDisk('old.bin')).toEqual(OLD);
      const created = await upload('new.bin', NEW, ifMatch(OLD_SHA));
      expect(created.body).toEqual({
        created: `/${at('new.bin')}`,
        size: NEW.length,
      });
    },
  );
});
