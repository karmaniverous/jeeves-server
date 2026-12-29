import fs from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  edit,
  editEvents,
  read,
  TEXT,
  useEditFixture,
  wire,
} from './testing/fileEditWire.js';
import { sha256Of } from './util/fileSha256.js';

useEditFixture();

describe('fileEdit', () => {
  it(
    'writes nothing when one edit does not match, naming it and the matches',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'When one of several edits does not fit, the others are written all the same.',
      },
    },
    async () => {
      const { status, body } = await edit({
        edits: [
          { oldText: 'alpha', newText: 'A' },
          { oldText: 'a', newText: 'x' },
        ],
      });
      expect([status, body.code]).toEqual([400, 'SERVER_INVALID_REQUEST']);
      expect(body.message).toBe(
        'edits[1]: oldText matches 4 times, not once as count asks; nothing was written',
      );
      expect(read()).toBe(TEXT);
      expect(await editEvents()).toEqual([]);
    },
  );

  it(
    'checks the hash under the file lock: of two edits over one version, one wins',
    {
      meta: {
        harm: 'data-loss',
        catches: 'Of two edits at the same moment, one is lost.',
      },
    },
    async () => {
      const send = (word: string) =>
        edit({
          edits: [{ oldText: 'alpha', newText: word }],
          expectedSha256: sha256Of(TEXT),
        });
      const replies = await Promise.all([send('one'), send('two')]);
      expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
      const winner = replies.find((r) => r.status === 200);
      expect(sha256Of(read())).toBe(winner?.body.sha256);
    },
  );

  it(
    'keeps a byte order mark and bytes outside the edits',
    {
      meta: {
        harm: 'data-loss',
        catches: 'An edit damages parts of the file that it does not name.',
      },
    },
    async () => {
      const bom = Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from('a\nb  \n\tc\n'),
      ]);
      fs.writeFileSync(wire.file, bom);
      await edit({ edits: [{ oldText: 'b  ', newText: 'B' }] });
      expect(fs.readFileSync(wire.file)).toEqual(
        Buffer.concat([
          Buffer.from([0xef, 0xbb, 0xbf]),
          Buffer.from('a\nB\n\tc\n'),
        ]),
      );
    },
  );
});
