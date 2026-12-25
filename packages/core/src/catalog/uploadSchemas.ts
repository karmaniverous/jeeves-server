/**
 * Schemas of the upload additions of 3.18 (#359; Decisions 96, 97, 105, 113, 115): `fileUpload`'s replace mode (`replace=1` with the expected current content's hash), its two replies (a new file, or a replaced one), and `uploadLink` (an expiring signed URL that uploads one path with no key). Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { configNotLoadedField, sha256Hex } from './contentSchemas.js';
import { shareQuerySchema } from './route.js';

/** `fileUpload` query: the share fields, `replace` and its precondition. */
export const fileUploadQuerySchema = shareQuerySchema.extend({
  /**
   * `1`: replace the existing file instead of creating one. Any other
   * value is a create, as 3.17 ignored the field (checked by the server).
   */
  replace: z
    .string()
    .optional()
    .describe(
      '1: replace the existing file at the path with the body, only over the version named by If-Match: <sha256> or expectedSha256 (required; without it 400, stale 409, nothing written). Without replace=1 an existing path is 409.',
    ),
  /**
   * The hash of the content being replaced, when not sent as `If-Match`;
   * 64 hex digits, checked by the server with `replace=1` only.
   */
  expectedSha256: z
    .string()
    .optional()
    .describe(
      'With replace=1: sha256 of the file being replaced (64 hex digits), as If-Match would send it. Part of an upload link for replace. Ignored without replace=1.',
    ),
});

/** `fileUpload` response when it creates a file. */
export const fileUploadCreatedSchema = z.object({
  /** Browse path of the new file. */
  created: z.string(),
  /** Its size in bytes. */
  size: z.number(),
});

/** `fileUpload` response when it replaces a file (`replace=1`). */
export const fileUploadReplacedSchema = z.object({
  /** Browse path of the replaced file. */
  replaced: z.string(),
  /** Its new size in bytes. */
  size: z.number(),
  /** Hex SHA-256 of the bytes written: the next precondition. */
  sha256: z.string(),
  /** Set when the file is the server's config and can't be loaded. */
  config: configNotLoadedField,
});

/** `fileUpload` response: the new file, or the replaced one. */
export const fileUploadResponseSchema = z.union([
  fileUploadCreatedSchema,
  fileUploadReplacedSchema,
]);

/** What an upload link does: make a new file, or replace one. */
export const uploadLinkModeSchema = z.enum(['create', 'replace']);

/** An upload link's mode. */
export type UploadLinkMode = z.infer<typeof uploadLinkModeSchema>;

/** `uploadLink` body. */
export const uploadLinkBodySchema = z.object({
  /** Create a new file, or replace the existing one. */
  mode: uploadLinkModeSchema.describe(
    'create: the link makes a new file (the path must not exist: 409). replace: the link replaces the existing file (missing: 404) only while it still holds the version the link names.',
  ),
  /**
   * For `replace`, the hash of the version to replace; left out, the
   * server reads the file's current hash when it issues the link.
   */
  expectedSha256: sha256Hex
    .optional()
    .describe(
      'replace only: sha256 of the version to replace (fileContent returns it); a file changed since answers 409 now. Left out, the link names the version the file holds now.',
    ),
});

/** `uploadLink` response. */
export const uploadLinkResponseSchema = z.object({
  /**
   * Absolute URL of the upload route for the path, signed: PUT the file's
   * bytes to it (`curl -T <file> <url>`), with no key.
   */
  url: z.string(),
  /** Expiry (Unix milliseconds, as a string). */
  exp: z.string(),
  /** What the link does. */
  mode: uploadLinkModeSchema,
  /** For `replace`, the hash of the version the link replaces. */
  expectedSha256: z.string().optional(),
});

/** `uploadLink` body, parsed. */
export type UploadLinkBody = z.infer<typeof uploadLinkBodySchema>;
