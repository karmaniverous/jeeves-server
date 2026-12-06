/**
 * `fileEdit`'s body and reply (Decisions 106, 110): at least one edit; an empty `oldText` and an edit that changes nothing are refused by the schema; `count` is a positive integer, left out by default; `expectedSha256` is a hex SHA-256; the body ceiling is 1 MiB and the diff cap 64 KiB.
 */

import { describe, expect, it } from 'vitest';

import {
  FILE_EDIT_BODY_LIMIT,
  FILE_EDIT_DIFF_MAX_BYTES,
  fileEditBodySchema,
  fileEditResponseSchema,
} from './fileEditSchemas.js';
import { SERVER_CATALOG } from './serverCatalog.js';

const edit = { oldText: 'a', newText: 'b' };

describe('fileEdit body', () => {
  it('takes ordered edits, a hash and dryRun, and leaves count out', () => {
    const body = {
      edits: [edit, { oldText: 'c\nd', newText: '', count: 2 }],
      expectedSha256: 'ab'.repeat(32),
      dryRun: true,
    };
    expect(fileEditBodySchema.parse(body)).toEqual(body);
  });

  it('needs at least one edit', () => {
    expect(fileEditBodySchema.safeParse({ edits: [] }).success).toBe(false);
    expect(fileEditBodySchema.safeParse({}).success).toBe(false);
  });

  it('refuses an empty oldText', () => {
    const result = fileEditBodySchema.safeParse({
      edits: [edit, { oldText: '', newText: 'x' }],
    });
    expect(result.error?.issues[0]?.path).toEqual(['edits', 1, 'oldText']);
  });

  it('refuses an edit that changes nothing, naming it', () => {
    const result = fileEditBodySchema.safeParse({
      edits: [edit, { oldText: 'same', newText: 'same' }],
    });
    expect(result.error?.issues[0]).toMatchObject({
      path: ['edits', 1],
      message: 'newText is the same as oldText: the edit would change nothing.',
    });
  });

  it.each(['\ud83d', 'a\udc00b', '\ud83d\ud83d\ude00'])(
    'refuses half a surrogate pair in oldText or newText (%j)',
    (broken) => {
      for (const bad of [
        { oldText: broken, newText: 'x' },
        { oldText: 'x', newText: broken },
      ])
        expect(fileEditBodySchema.safeParse({ edits: [bad] }).success).toBe(
          false,
        );
      // A whole pair is a character like any other.
      expect(
        fileEditBodySchema.safeParse({
          edits: [{ oldText: '😀', newText: 'a😀b' }],
        }).success,
      ).toBe(true);
    },
  );

  it.each([0, -1, 1.5, '2'])('refuses count %j', (count) => {
    expect(
      fileEditBodySchema.safeParse({ edits: [{ ...edit, count }] }).success,
    ).toBe(false);
  });

  it('refuses a hash that is no hex SHA-256', () => {
    expect(
      fileEditBodySchema.safeParse({ edits: [edit], expectedSha256: 'abc' })
        .success,
    ).toBe(false);
  });
});

describe('fileEdit entry', () => {
  it('has a body ceiling of 1 MiB and a diff cap of 64 KiB', () => {
    expect(FILE_EDIT_BODY_LIMIT).toBe(1024 * 1024);
    expect(FILE_EDIT_DIFF_MAX_BYTES).toBe(64 * 1024);
    expect(
      (SERVER_CATALOG.byName('fileEdit') as { bodyLimit?: number }).bodyLimit,
    ).toBe(FILE_EDIT_BODY_LIMIT);
  });

  it('marks only a preview with dryRun', () => {
    const reply = {
      path: '/j/a.md',
      size: 3,
      sha256: 'ab'.repeat(32),
      diff: '',
      diffTruncated: false,
    };
    expect(fileEditResponseSchema.parse(reply)).toEqual(reply);
    expect(
      fileEditResponseSchema.safeParse({ ...reply, dryRun: false }).success,
    ).toBe(false);
  });
});
