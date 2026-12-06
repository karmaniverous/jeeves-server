/**
 * `fileEdit` through the real app (#358; Decisions 93, 98, 106, 110): ordered literal edits written through the write path, all or none, in the file's line endings; the sha precondition (409), checked under the file lock; a diff in the reply and a preview with `dryRun`; `file_edited` in the event log, never the text; nothing written when nothing changed; a link followed and kept.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import {
  edit,
  editEvents,
  read,
  TEXT,
  url,
  useEditFixture,
  wire,
} from './testing/fileEditWire.js';
import { ADMIN_BEARER } from './testing/wireCalls.js';
import { sha256Of } from './util/fileSha256.js';

useEditFixture();

describe('fileEdit', () => {
  it("applies the edits in order, in the file's line endings, and answers the diff", async () => {
    const { status, body, keys } = await edit({
      edits: [
        { oldText: 'alpha beta\ngamma', newText: 'alpha\nBETA\ngamma' },
        { oldText: 'BETA', newText: 'beta' },
      ],
      expectedSha256: sha256Of(TEXT),
    });
    const expected = '# Plan\r\n\r\nalpha\r\nbeta\r\ngamma\r\n';
    expect(status).toBe(200);
    expect(read()).toBe(expected);
    expect(keys).toEqual(['path', 'size', 'sha256', 'diff', 'diffTruncated']);
    expect(body).toEqual({
      path: `${wire.mcp.wire.rootUrl}/edit.md`,
      size: Buffer.byteLength(expected),
      sha256: sha256Of(expected),
      diff: [
        `--- a${wire.mcp.wire.rootUrl}/edit.md`,
        `+++ b${wire.mcp.wire.rootUrl}/edit.md`,
        '@@ -1,4 +1,5 @@',
        ' # Plan',
        ' ',
        '-alpha beta',
        '+alpha',
        '+beta',
        ' gamma',
        '',
      ].join('\n'),
      diffTruncated: false,
    });
  });

  it('answers a sha256 the next edit can send', async () => {
    const first = await edit({ edits: [{ oldText: 'alpha', newText: 'A' }] });
    const second = await edit({
      edits: [{ oldText: 'gamma', newText: 'G' }],
      expectedSha256: first.body.sha256,
    });
    expect(second.status).toBe(200);
    expect(read()).toBe('# Plan\r\n\r\nA beta\r\nG\r\n');
  });

  it('leaves no temporary file beside the file', async () => {
    await edit({ edits: [{ oldText: 'alpha', newText: 'A' }] });
    expect(
      fs
        .readdirSync(wire.mcp.wire.contentDir)
        .filter((n) => n.includes('jeeves-tmp')),
    ).toEqual([]);
  });

  it('writes nothing when one edit does not match, naming it and the matches', async () => {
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
  });

  it('refuses a stale sha256 with 409 and writes nothing', async () => {
    const { status, body } = await edit({
      edits: [{ oldText: 'alpha', newText: 'A' }],
      expectedSha256: sha256Of('something else'),
    });
    expect([status, body.code]).toEqual([409, 'SERVER_CONFLICT']);
    expect(read()).toBe(TEXT);
  });

  it('takes the sha256 in upper case', async () => {
    const { status } = await edit({
      edits: [{ oldText: 'alpha', newText: 'A' }],
      expectedSha256: sha256Of(TEXT).toUpperCase(),
    });
    expect(status).toBe(200);
  });

  it('previews with dryRun: the diff and the would-be hash, nothing written or logged', async () => {
    const { status, body, keys } = await edit({
      edits: [{ oldText: 'gamma', newText: 'delta' }],
      dryRun: true,
    });
    expect(status).toBe(200);
    expect(keys.at(-1)).toBe('dryRun');
    expect(body.dryRun).toBe(true);
    expect(body.sha256).toBe(sha256Of(TEXT.replace('gamma', 'delta')));
    expect(body.diff).toContain('-gamma\n+delta\n');
    expect(read()).toBe(TEXT);
    expect(await editEvents()).toEqual([]);
  });

  it('logs file_edited with who, the path, size, hash and number of edits, never the text', async () => {
    const { body } = await edit(
      {
        edits: [
          { oldText: 'alpha', newText: 'SECRETWORD' },
          { oldText: 'gamma', newText: 'G' },
        ],
        expectedSha256: sha256Of(TEXT),
      },
      ADMIN_BEARER,
    );
    const events = await editEvents();
    expect(events).toHaveLength(1);
    const logged = JSON.parse(
      `{"kind":"file_edited"${events[0].slice(0, events[0].indexOf('}') + 1)}`,
    ) as Record<string, unknown>;
    expect(logged).toMatchObject({
      kind: 'file_edited',
      actor: WIRE_EMAILS.admin,
      path: `${wire.mcp.wire.rootUrl}/edit.md`,
      size: body.size,
      sha256: body.sha256,
      edits: 2,
    });
    expect(events[0]).not.toContain('SECRETWORD');
  });

  it('checks the hash under the file lock: of two edits over one version, one wins', async () => {
    const send = (word: string) =>
      edit({
        edits: [{ oldText: 'alpha', newText: word }],
        expectedSha256: sha256Of(TEXT),
      });
    const replies = await Promise.all([send('one'), send('two')]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = replies.find((r) => r.status === 200);
    expect(sha256Of(read())).toBe(winner?.body.sha256);
  });

  it('writes and logs nothing when the edits leave the text as it was', async () => {
    const before = fs.statSync(wire.file, { bigint: true });
    const { status, body } = await edit({
      edits: [
        { oldText: 'alpha', newText: 'omega' },
        { oldText: 'omega', newText: 'alpha' },
      ],
      expectedSha256: sha256Of(TEXT),
    });
    expect([status, body.diff, body.sha256]).toEqual([200, '', sha256Of(TEXT)]);
    // Not replaced: the same file, not a new one renamed over it.
    const after = fs.statSync(wire.file, { bigint: true });
    expect([after.ino, after.mtimeNs]).toEqual([before.ino, before.mtimeNs]);
    expect(await editEvents()).toEqual([]);
  });

  it('edits the real file through a linked folder and keeps the link', async () => {
    const real = path.join(wire.mcp.wire.contentDir, 'realdir');
    const link = path.join(wire.mcp.wire.contentDir, 'linkdir');
    fs.mkdirSync(real);
    fs.writeFileSync(path.join(real, 'in.md'), 'one two\n');
    // A junction on Windows needs no privilege.
    fs.symlinkSync(
      real,
      link,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    const { status } = await edit(
      { edits: [{ oldText: 'two', newText: '2' }] },
      undefined,
      url('linkdir/in.md'),
    );
    expect(status).toBe(200);
    expect(fs.readFileSync(path.join(real, 'in.md'), 'utf8')).toBe('one 2\n');
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readdirSync(real)).toEqual(['in.md']);
  });

  it('keeps a byte order mark and bytes outside the edits', async () => {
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
  });
});
