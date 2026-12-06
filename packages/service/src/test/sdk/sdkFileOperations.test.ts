// @vitest-environment node
/**
 * The SDK against the real app for the file and folder operations (Decision 39): create a file and a folder, upload a file's raw bytes, copy, rename, move and delete through the access hook and the real event log, a destructive call refused without `userConfirmed` as a `ServerError` (428), and the `path_*` events in `listEvents`.
 */

import { createHash } from 'node:crypto';

import { type ServerClient } from '@karmaniverous/jeeves-server-sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startWireApp, type WireApp } from '../wire/wireApp.js';
import { failure, SDK_KEYS, sdkClient } from './sdkHarness.js';

let wire: WireApp;
let admin: ServerClient;
let root: string;

beforeAll(async () => {
  wire = await startWireApp();
  wire.reset();
  admin = sdkClient(wire.app, { key: SDK_KEYS.admin });
  root = wire.rootUrl.slice(1);
});

afterAll(async () => {
  await wire.close();
});

describe('SDK round trip: file and folder operations', () => {
  it('creates, copies, renames, moves and deletes', async () => {
    await expect(
      admin.directoryCreate({ '*': `${root}/ops` }),
    ).resolves.toEqual({ created: `/${root}/ops` });
    await expect(
      admin.fileCreate({ '*': `${root}/ops/a.md`, content: '# A\n' }),
    ).resolves.toMatchObject({ created: `/${root}/ops/a.md`, size: 4 });
    await expect(
      admin.pathCopy({
        '*': `${root}/ops/a.md`,
        destination: `/${root}/ops`,
        name: 'b.md',
      }),
    ).resolves.toEqual({
      copied: 1,
      from: `/${root}/ops/a.md`,
      to: `/${root}/ops/b.md`,
    });
    await expect(
      admin.pathRename({
        '*': `${root}/ops/b.md`,
        name: 'c.md',
        userConfirmed: true,
      }),
    ).resolves.toMatchObject({ renamed: 1, to: `/${root}/ops/c.md` });
    await expect(
      admin.pathMove({
        '*': `${root}/ops/c.md`,
        destination: `/${root}`,
        userConfirmed: true,
      }),
    ).resolves.toMatchObject({ moved: 1, to: `/${root}/c.md` });
    await expect(
      admin.pathDelete({ '*': `${root}/ops`, dryRun: true }),
    ).resolves.toMatchObject({ dryRun: true, entries: 2 });
    await expect(
      admin.pathDelete({ '*': `${root}/ops`, userConfirmed: true }),
    ).resolves.toEqual({ deleted: 2, paths: [`/${root}/ops`] });
  });

  it('uploads a file as raw bytes', async () => {
    const bytes = new Uint8Array([0, 1, 254, 255]);
    await expect(
      admin.fileUpload({ '*': `${root}/up.bin`, body: bytes }),
    ).resolves.toEqual({ created: `/${root}/up.bin`, size: 4 });
    await expect(
      failure(admin.fileUpload({ '*': `${root}/up.bin`, body: bytes })),
    ).resolves.toMatchObject({ status: 409, code: 'SERVER_CONFLICT' });
    await expect(
      admin.pathDelete({ '*': `${root}/up.bin`, userConfirmed: true }),
    ).resolves.toMatchObject({ deleted: 1 });
  });

  it('replaces a file over its sha256, and gets an upload link (3.18)', async () => {
    const created = await admin.fileUpload({
      '*': `${root}/swap.bin`,
      body: new Uint8Array([1]),
    });
    expect(created).toEqual({ created: `/${root}/swap.bin`, size: 1 });
    const sha = createHash('sha256')
      .update(Buffer.from([1]))
      .digest('hex');
    await expect(
      admin.fileUpload({
        '*': `${root}/swap.bin`,
        body: new Uint8Array([2, 3]),
        replace: '1',
        expectedSha256: sha,
      }),
    ).resolves.toEqual({
      replaced: `/${root}/swap.bin`,
      size: 2,
      sha256: createHash('sha256')
        .update(Buffer.from([2, 3]))
        .digest('hex'),
    });
    const link = await admin.uploadLink({
      '*': `${root}/linked.bin`,
      mode: 'create',
    });
    expect(link).toMatchObject({ mode: 'create' });
    expect(link.url).toMatch(
      new RegExp(`^https://wire\\.test/api/upload/${root}/linked\\.bin\\?k=`),
    );
    await expect(
      admin.pathDelete({ '*': `${root}/swap.bin`, userConfirmed: true }),
    ).resolves.toMatchObject({ deleted: 1 });
  });

  it('refuses a destructive call without userConfirmed (428)', async () => {
    await expect(
      failure(admin.pathDelete({ '*': `${root}/c.md` })),
    ).resolves.toMatchObject({
      status: 428,
      code: 'SERVER_CONFIRMATION_REQUIRED',
    });
  });

  it('logs every operation to the event log', async () => {
    const entries = await admin.listEvents({ limit: '100' });
    const kinds = entries
      .map((e) => ('kind' in e ? String(e.kind) : ''))
      .filter((k) => k.startsWith('path_'));
    expect(kinds.sort()).toEqual([
      'path_copied',
      'path_created',
      'path_created',
      'path_created',
      'path_created',
      'path_deleted',
      'path_deleted',
      'path_deleted',
      'path_moved',
      'path_renamed',
    ]);
  });
});
