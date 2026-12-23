/**
 * Schemas of the file and folder operation entries (Decisions 39, 43, 44, 46, 55; next-api.md): `fileCreate`, `fileUpload` (its body ceiling and media type; its query and replies in `uploadSchemas.ts`), `directoryCreate`, `pathDelete`, `pathCopy`, `pathMove` and `pathRename`, their `dryRun` preview and their completed results, a shape no preview can be mistaken for. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { CONFIG_LIMIT_CEILINGS } from './limits.js';

/** Largest `fileCreate` body (bytes): the fixed catalog ceiling (Decision 53). */
export const FILE_CREATE_BODY_LIMIT = 2 * 1024 * 1024;

/** `fileCreate` body: at most one of `content` and `contentBase64`. */
export const fileCreateBodySchema = z
  .object({
    /** UTF-8 text of the new file. */
    content: z
      .string()
      .optional()
      .describe(
        'Text of the new file (UTF-8). Send at most one of content and contentBase64; without either the file is empty.',
      ),
    /** Bytes of the new file, base64-encoded. */
    contentBase64: z
      .base64()
      .optional()
      .describe(
        'Bytes of the new file, base64-encoded, up to files.createBase64MaxBytes decoded (default 1 MiB). Send at most one of content and contentBase64.',
      ),
  })
  .refine(
    (body) => body.content === undefined || body.contentBase64 === undefined,
    { error: 'Send at most one of content and contentBase64.' },
  );

/** `fileCreate` response. */
export const fileCreateResponseSchema = z.object({
  /** Browse path of the new file. */
  created: z.string(),
  /** Its size in bytes. */
  size: z.number(),
  /** Hex SHA-256 of its bytes. */
  sha256: z.string(),
});

/**
 * Largest `fileUpload` body (bytes): the fixed catalog ceiling, the
 * `files.uploadMaxMb` ceiling in bytes (Decision 53).
 */
export const FILE_UPLOAD_BODY_LIMIT =
  CONFIG_LIMIT_CEILINGS.filesUploadMaxMb * 1024 * 1024;

/** Media type of a `fileUpload` body: the file's bytes as they are. */
export const FILE_UPLOAD_CONTENT_TYPE = 'application/octet-stream';

/** `directoryCreate` response. */
export const directoryCreateResponseSchema = z.object({
  /** Browse path of the new folder. */
  created: z.string(),
});

/** `userConfirmed` of the destructive operations (Decision 44). */
const userConfirmed = z
  .boolean()
  .optional()
  .describe(
    'true only after the user agreed to this exact operation: ask the user first. Without it nothing changes and the call fails with 428 SERVER_CONFIRMATION_REQUIRED, whose message says what would happen.',
  );

/** `dryRun` of every path operation. */
const dryRun = z
  .boolean()
  .optional()
  .describe(
    'true: change nothing and answer the preview (paths, entries, bytes, crossDrive). Wins over userConfirmed.',
  );

/** A destination folder's browse path. */
const destination = z
  .string()
  .min(1)
  .describe('Browse path of the destination folder (e.g. "<drive>/path/to").');

/** A new name in the destination folder. */
const optionalName = z
  .string()
  .min(1)
  .optional()
  .describe('Name in the destination folder; default: the source name.');

/** `pathDelete` body. */
export const pathDeleteBodySchema = z.object({ userConfirmed, dryRun });

/** `pathCopy` body (no confirmation: a copy destroys nothing). */
export const pathCopyBodySchema = z.object({
  destination,
  /** The copy's name; the source's own when left out. */
  name: optionalName,
  dryRun,
});

/** `pathMove` body. */
export const pathMoveBodySchema = z.object({
  destination,
  /** The item's name after the move; unchanged when left out. */
  name: optionalName,
  userConfirmed,
  dryRun,
});

/** `pathRename` body. */
export const pathRenameBodySchema = z.object({
  /** A name, not a path: the item stays in its folder. */
  name: z.string().min(1).describe('New name, in the same folder.'),
  userConfirmed,
  dryRun,
});

/** The preview a `dryRun` answers. */
export const pathOperationPreviewSchema = z.object({
  /** Always true: nothing was changed. */
  dryRun: z.literal(true),
  /** Browse paths: the source, then the destination when there is one. */
  paths: z.array(z.string()),
  /** Files, folders and links the operation would touch. */
  entries: z.number(),
  /** Total size of the files (bytes). */
  bytes: z.number(),
  /** True when a move would cross drives (copy, then delete). */
  crossDrive: z.boolean(),
});

/** A completed `pathDelete`. */
const deletedSchema = z.object({
  /** Entries removed. */
  deleted: z.number(),
  /** Browse paths removed. */
  paths: z.array(z.string()),
});

/** Source and destination browse paths of a completed copy, move or rename. */
const fromTo = {
  /** Browse path of the source. */
  from: z.string(),
  /** Browse path of the result. */
  to: z.string(),
};

/** `pathDelete` response: the deletion, or the preview. */
export const pathDeleteResponseSchema = z.union([
  deletedSchema,
  pathOperationPreviewSchema,
]);

/** `pathCopy` response: entries copied, or the preview. */
export const pathCopyResponseSchema = z.union([
  z.object({
    /** Files and folders copied, the source itself included. */
    copied: z.number(),
    ...fromTo,
  }),
  pathOperationPreviewSchema,
]);

/** `pathMove` response: entries moved, or the preview. */
export const pathMoveResponseSchema = z.union([
  z.object({
    /** Files and folders moved, the source itself included. */
    moved: z.number(),
    ...fromTo,
  }),
  pathOperationPreviewSchema,
]);

/** `pathRename` response: entries renamed, or the preview. */
export const pathRenameResponseSchema = z.union([
  z.object({
    /**
     * Files and folders whose path changed: the item, and everything in it when
     * it is a folder.
     */
    renamed: z.number(),
    ...fromTo,
  }),
  pathOperationPreviewSchema,
]);

/** A `dryRun` preview. */
export type PathOperationPreview = z.infer<typeof pathOperationPreviewSchema>;
