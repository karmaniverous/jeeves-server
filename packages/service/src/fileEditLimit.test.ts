/**
 * `fileEdit`'s cap on edits (Decision 121): a call takes at most `FILE_EDIT_MAX_EDITS` (100) edits; one more answers 400 `SERVER_INVALID_REQUEST` naming the limit, and nothing is written or logged.
 */

import fs from 'node:fs';

import { FILE_EDIT_MAX_EDITS } from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import {
  edit,
  editEvents,
  url,
  useEditFixture,
  wire,
} from './testing/fileEditWire.js';

useEditFixture();

/** A file of 101 lines, `item-000;` to `item-100;`, each found once. */
const LINES = Array.from(
  { length: FILE_EDIT_MAX_EDITS + 1 },
  (_v, i) => `item-${String(i).padStart(3, '0')};`,
);

/** The first `n` edits, each upper-casing one line. */
const edits = (n: number) =>
  LINES.slice(0, n).map((line) => ({
    oldText: line,
    newText: line.toUpperCase(),
  }));

describe('fileEdit edit cap', () => {
  it(`applies ${String(FILE_EDIT_MAX_EDITS)} edits in one call`, async () => {
    fs.writeFileSync(wire.file, LINES.join('\n') + '\n');
    const { status } = await edit({ edits: edits(FILE_EDIT_MAX_EDITS) });
    expect(status).toBe(200);
    const after = fs.readFileSync(wire.file, 'utf8').split('\n');
    expect(after[FILE_EDIT_MAX_EDITS - 1]).toBe('ITEM-099;');
    expect(after[FILE_EDIT_MAX_EDITS]).toBe('item-100;');
  });

  it('refuses one more with 400 naming the limit, writing and logging nothing', async () => {
    const text = LINES.join('\n') + '\n';
    fs.writeFileSync(wire.file, text);
    const { status, body } = await edit({
      edits: edits(FILE_EDIT_MAX_EDITS + 1),
    });
    expect([status, body.code]).toEqual([400, 'SERVER_INVALID_REQUEST']);
    expect(body.message).toBe(
      '101 edits, over the limit of 100 in one call: send them in several calls, each with the sha256 the last one answered',
    );
    expect(fs.readFileSync(wire.file, 'utf8')).toBe(text);
    expect(await editEvents()).toEqual([]);
  });

  it('refuses them before it reads the file: 400 even for a missing file', async () => {
    const { status, body } = await edit(
      { edits: edits(FILE_EDIT_MAX_EDITS + 1) },
      undefined,
      url('missing.md'),
    );
    expect([status, body.code]).toEqual([400, 'SERVER_INVALID_REQUEST']);
  });
});
