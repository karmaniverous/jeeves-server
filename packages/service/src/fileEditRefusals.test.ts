import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { edit, url, useEditFixture, wire } from './testing/fileEditWire.js';
import { adminSession } from './testing/wireCalls.js';

useEditFixture();

describe('fileEdit refusals', () => {
  it(
    'refuses a file that is not valid UTF-8',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Editing a file in another encoding destroys its special characters.',
      },
    },
    async () => {
      fs.writeFileSync(wire.file, Buffer.from([0x61, 0x0a, 0xc3, 0x28, 0x0a]));
      const { status, body } = await edit({
        edits: [{ oldText: 'a', newText: 'b' }],
      });
      expect([status, body.code]).toEqual([400, 'SERVER_INVALID_REQUEST']);
      expect(body.message).toContain('not valid UTF-8');
      expect(fs.readFileSync(wire.file)).toEqual(
        Buffer.from([0x61, 0x0a, 0xc3, 0x28, 0x0a]),
      );
    },
  );

  it(
    'refuses a binary file with 415, an image naming fileImage',
    {
      meta: {
        harm: 'data-loss',
        catches: 'Editing a binary file destroys it.',
      },
    },
    async () => {
      const payload = { edits: [{ oldText: 'a', newText: 'b' }] };
      const bytes = Buffer.from(Array.from({ length: 256 }, (_v, i) => i));
      fs.writeFileSync(path.join(wire.mcp.wire.contentDir, 'edit.bin'), bytes);
      const bin = await edit(payload, adminSession(), url('edit.bin'));
      expect([bin.status, bin.body.code, bin.body.message]).toEqual([
        415,
        'SERVER_UNSUPPORTED_MEDIA',
        'edit.bin is not a text file: use downloadLink to get it',
      ]);
      expect(
        fs.readFileSync(path.join(wire.mcp.wire.contentDir, 'edit.bin')),
      ).toEqual(bytes);
      const png = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0,
      ]);
      fs.writeFileSync(path.join(wire.mcp.wire.contentDir, 'edit.dat'), png);
      const image = await edit(payload, adminSession(), url('edit.dat'));
      expect([image.status, image.body.message]).toEqual([
        415,
        'edit.dat is an image, not text: use fileImage to see it or downloadLink to get it',
      ]);
    },
  );
});
