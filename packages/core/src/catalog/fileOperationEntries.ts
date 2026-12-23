/**
 * The file and folder operation entries of the server catalog (Decisions 39, 46): `fileCreate`, `fileUpload` (raw bytes; `replace=1` over a precondition from 3.18), `uploadLink` (a signed URL for one upload, 3.18), `directoryCreate`, `pathDelete`, `pathCopy`, `pathMove`, `pathRename`. Each takes the source (or new) browse path as `*`, so the access hook scope-checks it before the body is read; identity credentials only, the MCP key included. Delete, move and rename are `destructive`, so MCP clients see `destructiveHint`. Pure.
 *
 * @packageDocumentation
 */

import {
  directoryCreateResponseSchema,
  FILE_CREATE_BODY_LIMIT,
  FILE_UPLOAD_BODY_LIMIT,
  FILE_UPLOAD_CONTENT_TYPE,
  fileCreateBodySchema,
  fileCreateResponseSchema,
  pathCopyBodySchema,
  pathCopyResponseSchema,
  pathDeleteBodySchema,
  pathDeleteResponseSchema,
  pathMoveBodySchema,
  pathMoveResponseSchema,
  pathRenameBodySchema,
  pathRenameResponseSchema,
} from './fileOperationSchemas.js';
import {
  access,
  INSIDER_OR_BEARER,
  route,
  SHARE_QUERY,
  wildcardParams,
} from './route.js';
import {
  fileUploadQuerySchema,
  fileUploadResponseSchema,
  uploadLinkBodySchema,
  uploadLinkResponseSchema,
} from './uploadSchemas.js';

/** The path field of an entry that makes a new file or folder. */
const NEW_PATH = {
  /**
   * Where the new item goes. Its parent folder must exist, and the new path
   * must be in the caller's scopes.
   */
  params: wildcardParams(
    'Browse path of the new file or folder (e.g. "<drive>/path/to/new.md"); its folder must exist.',
  ),
} as const;

/** The path field of an entry that acts on an existing file or folder. */
const SOURCE_PATH = {
  /**
   * The item to act on. A folder stands for everything in it, and every entry
   * must be in the caller's scopes.
   */
  params: wildcardParams(
    'Browse path of the file or folder (e.g. "<drive>/path/to/item").',
  ),
} as const;

/** The file and folder operation entries. */
export const FILE_OPERATION_ENTRIES = [
  {
    ...route('fileCreate', 'POST', '/api/create-file/*'),
    ...NEW_PATH,
    ...SHARE_QUERY,
    /**
     * The new file's text or base64 bytes, not both; neither makes an empty
     * file.
     */
    body: fileCreateBodySchema,
    /** The new file, with its hash for a later `fileWrite` or `fileEdit`. */
    response: fileCreateResponseSchema,
    ...access(INSIDER_OR_BEARER, 'write'),
    /**
     * In bytes (2 MiB): room for the largest base64 content config can allow.
     * Larger files go through `fileUpload` or `uploadLink`.
     */
    bodyLimit: FILE_CREATE_BODY_LIMIT,
  },
  {
    // Raw bytes (Decision 46): the access hook runs before the body is read.
    ...route('fileUpload', 'PUT', '/api/upload/*'),
    ...NEW_PATH,
    /** The share parameters, and for a replacement, the version it replaces. */
    query: fileUploadQuerySchema,
    /** The body is the file itself, not JSON or a form. */
    requestContentType: FILE_UPLOAD_CONTENT_TYPE,
    /** `created` for a new file, `replaced` for one written over. */
    response: fileUploadResponseSchema,
    ...access(INSIDER_OR_BEARER, 'write'),
    /**
     * In bytes: the most `files.uploadMaxMb` can be set to. The configured
     * limit is usually lower and is checked separately.
     */
    bodyLimit: FILE_UPLOAD_BODY_LIMIT,
  },
  {
    // A signed URL for one later fileUpload, usable with no key (#359).
    ...route('uploadLink', 'POST', '/api/upload-link/*'),
    /**
     * Where the link uploads to. `create` needs the path free, `replace` needs
     * a file there.
     */
    params: wildcardParams(
      'Browse path the link uploads to (e.g. "<drive>/path/to/file.bin"): a new file for create, the existing file for replace.',
    ),
    ...SHARE_QUERY,
    /**
     * Whether the link creates or replaces, and which version it may replace.
     */
    body: uploadLinkBodySchema,
    /**
     * The signed URL and when it expires. Anyone who holds the URL can use it,
     * once.
     */
    response: uploadLinkResponseSchema,
    ...access(INSIDER_OR_BEARER, 'write'),
  },
  {
    ...route('directoryCreate', 'POST', '/api/create-directory/*'),
    ...NEW_PATH,
    ...SHARE_QUERY,
    /** The new folder. */
    response: directoryCreateResponseSchema,
    ...access(INSIDER_OR_BEARER, 'write'),
  },
  {
    ...route('pathDelete', 'POST', '/api/delete/*'),
    ...SOURCE_PATH,
    ...SHARE_QUERY,
    /** The user's confirmation, or a request for the preview. */
    body: pathDeleteBodySchema,
    /** What was deleted, or the preview when `dryRun` was set. */
    response: pathDeleteResponseSchema,
    ...access(INSIDER_OR_BEARER, 'destructive'),
  },
  {
    ...route('pathCopy', 'POST', '/api/copy/*'),
    ...SOURCE_PATH,
    ...SHARE_QUERY,
    /**
     * The destination folder, and a new name if it changes. It takes no
     * confirmation, since nothing is lost.
     */
    body: pathCopyBodySchema,
    /** What was copied, or the preview when `dryRun` was set. */
    response: pathCopyResponseSchema,
    ...access(INSIDER_OR_BEARER, 'write'),
  },
  {
    ...route('pathMove', 'POST', '/api/move/*'),
    ...SOURCE_PATH,
    ...SHARE_QUERY,
    /**
     * The destination folder, a new name if it changes, and the user's
     * confirmation.
     */
    body: pathMoveBodySchema,
    /** What was moved, or the preview when `dryRun` was set. */
    response: pathMoveResponseSchema,
    ...access(INSIDER_OR_BEARER, 'destructive'),
  },
  {
    ...route('pathRename', 'POST', '/api/rename/*'),
    ...SOURCE_PATH,
    ...SHARE_QUERY,
    /** The new name, and the user's confirmation. */
    body: pathRenameBodySchema,
    /** What was renamed, or the preview when `dryRun` was set. */
    response: pathRenameResponseSchema,
    ...access(INSIDER_OR_BEARER, 'destructive'),
  },
] as const;
