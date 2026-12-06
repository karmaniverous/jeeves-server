/**
 * Upload replace (#359; Decisions 96, 98, 114), through the real app: `PUT /api/upload/*?replace=1` replaces an existing file only over the version named by `If-Match` or `expectedSha256`, answers the new hash and logs `file_replaced`; without the precondition 400, stale 409, a missing file 404, a folder 400, nothing written in each case; without `replace` the route never overwrites, as in 3.17; an MCP key may replace; the real file is replaced through a linked folder.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  at,
  eventsOf,
  OLD,
  OLD_SHA,
  onDisk,
  up,
  upload,
  useUploadFixture,
} from './testing/uploadWire.js';
import { ADMIN_BEARER, adminSession } from './testing/wireCalls.js';
import { sha256Of } from './util/fileSha256.js';

useUploadFixture();

const NEW = Buffer.from('replaced\n');

/** The admin session plus an `If-Match` header. */
const ifMatch = (value: string) => ({ ...adminSession(), 'if-match': value });

describe('fileUpload replace', () => {
  it('replaces the file over If-Match, answers the new hash and logs file_replaced', async () => {
    const reply = await upload('old.bin?replace=1', NEW, ifMatch(OLD_SHA));
    expect([reply.status, reply.body]).toEqual([
      200,
      {
        replaced: `/${at('old.bin')}`,
        size: NEW.length,
        sha256: sha256Of(NEW),
      },
    ]);
    expect(onDisk('old.bin')).toEqual(NEW);
    const [event] = await eventsOf('file_replaced');
    expect(event).toMatchObject({
      actor: 'admin@wire.test',
      path: `/${at('old.bin')}`,
      size: NEW.length,
      sha256: sha256Of(NEW),
    });
    expect(await eventsOf('path_created')).toEqual([]);
  });

  it('takes the hash quoted, in upper case, or as expectedSha256', async () => {
    const quoted = await upload(
      'old.bin?replace=1',
      NEW,
      ifMatch(`"${OLD_SHA.toUpperCase()}"`),
    );
    expect(quoted.status).toBe(200);
    const again = await upload(
      `old.bin?replace=1&expectedSha256=${sha256Of(NEW)}`,
      OLD,
    );
    expect(again.status).toBe(200);
    expect(onDisk('old.bin')).toEqual(OLD);
  });

  it('refuses a replace without a precondition (400), writing nothing', async () => {
    const reply = await upload('old.bin?replace=1', NEW);
    expect([reply.status, reply.code]).toEqual([400, 'SERVER_INVALID_REQUEST']);
    expect(reply.body.message).toContain(
      'If-Match: <sha256> or expectedSha256',
    );
    expect(onDisk('old.bin')).toEqual(OLD);
  });

  it('refuses a malformed If-Match, or two preconditions that differ (400)', async () => {
    for (const reply of [
      await upload('old.bin?replace=1', NEW, ifMatch('W/"abc"')),
      await upload('old.bin?replace=1', NEW, ifMatch('*')),
      await upload('old.bin?replace=1', NEW, ifMatch(`"${OLD_SHA}`)),
      await upload(
        `old.bin?replace=1&expectedSha256=${'ab'.repeat(32)}`,
        NEW,
        ifMatch(OLD_SHA),
      ),
    ])
      expect([reply.status, reply.code]).toEqual([
        400,
        'SERVER_INVALID_REQUEST',
      ]);
    expect(onDisk('old.bin')).toEqual(OLD);
  });

  it('refuses a repeated precondition or replace field (400) with the codes the guide names', async () => {
    for (const [query, code] of [
      [
        `replace=1&expectedSha256=${OLD_SHA}&expectedSha256=${OLD_SHA}`,
        'SERVER_INVALID_REQUEST',
      ],
      [
        `replace=1&replace=1&expectedSha256=${OLD_SHA}`,
        'SERVER_INVALID_REQUEST',
      ],
      ['replace=0&replace=0', 'SERVER_INVALID_REQUEST'],
      [
        `expectedSha256=${OLD_SHA}&expectedSha256=${OLD_SHA}`,
        'FST_ERR_VALIDATION',
      ],
    ]) {
      const reply = await upload(`old.bin?${query}`, NEW);
      expect([query, reply.status, reply.code]).toEqual([query, 400, code]);
    }
    expect(onDisk('old.bin')).toEqual(OLD);
  });

  it('refuses a stale hash with 409, writing and logging nothing', async () => {
    const reply = await upload(
      'old.bin?replace=1',
      NEW,
      ifMatch(sha256Of('something else')),
    );
    expect([reply.status, reply.code]).toEqual([409, 'SERVER_CONFLICT']);
    expect(onDisk('old.bin')).toEqual(OLD);
    expect(await eventsOf('file_replaced')).toEqual([]);
  });

  it('answers 404 for a missing file and 400 for a folder', async () => {
    const missing = await upload('none.bin?replace=1', NEW, ifMatch(OLD_SHA));
    expect([missing.status, missing.code]).toEqual([404, 'SERVER_NOT_FOUND']);
    expect(fs.existsSync(path.join(up.dir, 'none.bin'))).toBe(false);
    fs.mkdirSync(path.join(up.dir, 'box'));
    const folder = await upload('box?replace=1', NEW, ifMatch(OLD_SHA));
    expect([folder.status, folder.code]).toEqual([400, 'SERVER_NOT_A_FILE']);
  });

  it('answers 404 for a temporary sibling (Decision 118)', async () => {
    const temp = '.old.bin.jeeves-tmp-0a1b2c';
    fs.writeFileSync(path.join(up.dir, temp), OLD);
    const reply = await upload(`${temp}?replace=1`, NEW, ifMatch(OLD_SHA));
    expect([reply.status, reply.code]).toEqual([404, 'SERVER_NOT_FOUND']);
    expect(fs.readFileSync(path.join(up.dir, temp))).toEqual(OLD);
  });

  it('still never overwrites without replace, whatever If-Match says', async () => {
    const reply = await upload('old.bin', NEW, ifMatch(OLD_SHA));
    expect([reply.status, reply.code]).toEqual([409, 'SERVER_CONFLICT']);
    expect(onDisk('old.bin')).toEqual(OLD);
    const created = await upload('new.bin', NEW, ifMatch(OLD_SHA));
    expect(created.body).toEqual({
      created: `/${at('new.bin')}`,
      size: NEW.length,
    });
  });

  it('creates as 3.17 did when replace is anything but 1, ignoring expectedSha256', async () => {
    for (const [i, query] of [
      'replace=true',
      'replace=0',
      'expectedSha256=not-a-hash',
    ].entries()) {
      const reply = await upload(`n${String(i)}.bin?${query}`, NEW);
      expect([query, reply.status]).toEqual([query, 200]);
    }
  });

  it('lets an MCP key replace, as the insider', async () => {
    const reply = await upload('old.bin?replace=1', NEW, {
      ...ADMIN_BEARER,
      'if-match': OLD_SHA,
    });
    expect(reply.status).toBe(200);
    expect(onDisk('old.bin')).toEqual(NEW);
  });

  it('replaces the real file through a linked folder and keeps the link', async () => {
    fs.symlinkSync(
      up.dir,
      path.join(up.mcp.wire.contentDir, 'linked'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    const reply = await up.mcp.wire.app.inject({
      method: 'PUT',
      url: `/api/upload/${up.mcp.wire.rootUrl.slice(1)}/linked/old.bin?replace=1`,
      headers: {
        ...ifMatch(OLD_SHA),
        'content-type': 'application/octet-stream',
      },
      payload: NEW,
    });
    expect(reply.statusCode).toBe(200);
    expect(onDisk('old.bin')).toEqual(NEW);
    expect(
      fs
        .lstatSync(path.join(up.mcp.wire.contentDir, 'linked'))
        .isSymbolicLink(),
    ).toBe(true);
    expect(fs.readdirSync(up.dir).sort()).toEqual(['old.bin']);
  });
});
