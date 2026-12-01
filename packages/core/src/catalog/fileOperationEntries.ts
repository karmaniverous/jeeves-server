/**
 * The file and folder operation entries of the server catalog (Decisions 39, 46): `fileCreate`, `fileUpload` (raw bytes), `directoryCreate`, `pathDelete`, `pathCopy`, `pathMove`, `pathRename`. Each takes the source (or new) browse path as `*`, so the access hook scope-checks it before the body is read; identity credentials only, the MCP key included. Delete, move and rename are `destructive`, so MCP clients see `destructiveHint`. Pure.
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
  fileUploadResponseSchema,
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
  INSIDER_OR_BEARER,
  route,
  shareQuerySchema,
  wildcardParams,
} from './route.js';

/** `*` of an entry that makes a new file or folder. */
const newPathParams = wildcardParams(
  'Browse path of the new file or folder (e.g. "<drive>/path/to/new.md"); its folder must exist.',
);

/** `*` of an entry that acts on an existing file or folder. */
const sourcePathParams = wildcardParams(
  'Browse path of the file or folder (e.g. "<drive>/path/to/item").',
);

/** The file and folder operation entries. */
export const FILE_OPERATION_ENTRIES = [
  {
    ...route('fileCreate', 'POST', '/api/create-file/*'),
    params: newPathParams,
    query: shareQuerySchema,
    body: fileCreateBodySchema,
    response: fileCreateResponseSchema,
    auth: INSIDER_OR_BEARER,
    kind: 'write',
    bodyLimit: FILE_CREATE_BODY_LIMIT,
  },
  {
    // Raw bytes (Decision 46): the access hook runs before the body is read.
    ...route('fileUpload', 'PUT', '/api/upload/*'),
    params: newPathParams,
    query: shareQuerySchema,
    requestContentType: FILE_UPLOAD_CONTENT_TYPE,
    response: fileUploadResponseSchema,
    auth: INSIDER_OR_BEARER,
    kind: 'write',
    bodyLimit: FILE_UPLOAD_BODY_LIMIT,
  },
  {
    ...route('directoryCreate', 'POST', '/api/create-directory/*'),
    params: newPathParams,
    query: shareQuerySchema,
    response: directoryCreateResponseSchema,
    auth: INSIDER_OR_BEARER,
    kind: 'write',
  },
  {
    ...route('pathDelete', 'POST', '/api/delete/*'),
    params: sourcePathParams,
    query: shareQuerySchema,
    body: pathDeleteBodySchema,
    response: pathDeleteResponseSchema,
    auth: INSIDER_OR_BEARER,
    kind: 'destructive',
  },
  {
    ...route('pathCopy', 'POST', '/api/copy/*'),
    params: sourcePathParams,
    query: shareQuerySchema,
    body: pathCopyBodySchema,
    response: pathCopyResponseSchema,
    auth: INSIDER_OR_BEARER,
    kind: 'write',
  },
  {
    ...route('pathMove', 'POST', '/api/move/*'),
    params: sourcePathParams,
    query: shareQuerySchema,
    body: pathMoveBodySchema,
    response: pathMoveResponseSchema,
    auth: INSIDER_OR_BEARER,
    kind: 'destructive',
  },
  {
    ...route('pathRename', 'POST', '/api/rename/*'),
    params: sourcePathParams,
    query: shareQuerySchema,
    body: pathRenameBodySchema,
    response: pathRenameResponseSchema,
    auth: INSIDER_OR_BEARER,
    kind: 'destructive',
  },
] as const;
