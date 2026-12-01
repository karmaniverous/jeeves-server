/**
 * The file and folder operation schemas (Decisions 43, 44): `fileCreate` takes at most one of `content` and `contentBase64` and only real base64, its entry carries the fixed 2 MiB body ceiling, a completed result never reads as a preview, and the confirmation and preview flags are booleans.
 */

import { describe, expect, it } from 'vitest';

import {
  FILE_CREATE_BODY_LIMIT,
  FILE_UPLOAD_BODY_LIMIT,
  fileCreateBodySchema,
  pathCopyBodySchema,
  pathDeleteBodySchema,
  pathDeleteResponseSchema,
  pathMoveResponseSchema,
  pathOperationPreviewSchema,
  pathRenameBodySchema,
} from './fileOperationSchemas.js';
import { SERVER_CATALOG } from './serverCatalog.js';

describe('fileCreate body', () => {
  it.each([
    [{}, true],
    [{ content: 'text' }, true],
    [{ contentBase64: 'aGVsbG8=' }, true],
    [{ content: 'text', contentBase64: 'aGVsbG8=' }, false],
    [{ contentBase64: 'not base64!' }, false],
  ])('%j parses: %s', (body, success) => {
    expect(fileCreateBodySchema.safeParse(body).success).toBe(success);
  });

  it('is limited to 2 MiB on the route (Decision 53)', () => {
    expect(FILE_CREATE_BODY_LIMIT).toBe(2 * 1024 * 1024);
    expect(SERVER_CATALOG.byName('fileCreate')).toHaveProperty(
      'bodyLimit',
      FILE_CREATE_BODY_LIMIT,
    );
  });
});

describe('fileUpload', () => {
  it('takes raw bytes up to the 100 MiB ceiling (Decisions 46, 53)', () => {
    expect(FILE_UPLOAD_BODY_LIMIT).toBe(100 * 1024 * 1024);
    expect(SERVER_CATALOG.byName('fileUpload')).toMatchObject({
      requestContentType: 'application/octet-stream',
      bodyLimit: FILE_UPLOAD_BODY_LIMIT,
    });
    expect(SERVER_CATALOG.byName('fileUpload')).not.toHaveProperty('body');
  });
});

describe('path operation bodies', () => {
  it('take userConfirmed and dryRun as booleans only', () => {
    expect(
      pathDeleteBodySchema.safeParse({ userConfirmed: 'yes' }).success,
    ).toBe(false);
    expect(pathDeleteBodySchema.safeParse({ dryRun: 1 }).success).toBe(false);
    expect(
      pathDeleteBodySchema.safeParse({ userConfirmed: true, dryRun: false })
        .success,
    ).toBe(true);
  });

  it('need a destination for a copy and a name for a rename', () => {
    expect(pathCopyBodySchema.safeParse({}).success).toBe(false);
    expect(pathCopyBodySchema.safeParse({ destination: '' }).success).toBe(
      false,
    );
    expect(pathRenameBodySchema.safeParse({ name: '' }).success).toBe(false);
  });
});

describe('path operation responses', () => {
  const preview = {
    dryRun: true,
    paths: ['/j/a'],
    entries: 3,
    bytes: 10,
    crossDrive: false,
  };

  it('accept a preview or a completed result', () => {
    expect(pathDeleteResponseSchema.safeParse(preview).success).toBe(true);
    expect(
      pathDeleteResponseSchema.safeParse({ deleted: 3, paths: ['/j/a'] })
        .success,
    ).toBe(true);
    expect(
      pathMoveResponseSchema.safeParse({ moved: 1, from: '/j/a', to: '/j/b' })
        .success,
    ).toBe(true);
  });

  it('never read a completed result as a preview', () => {
    expect(
      pathOperationPreviewSchema.safeParse({ deleted: 3, paths: ['/j/a'] })
        .success,
    ).toBe(false);
    expect(
      pathOperationPreviewSchema.safeParse({ ...preview, dryRun: false })
        .success,
    ).toBe(false);
  });
});
