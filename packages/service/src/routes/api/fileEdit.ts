/**
 * Find-and-replace edit API route for insiders (#358; Decisions 93, 98, 106, 110, 111, 115, 121).
 *
 * Handler: `fileEdit` (POST /api/edit-file/*; applies at most `FILE_EDIT_MAX_EDITS` ordered literal edits to an existing UTF-8 text file within `files.textMaxMb`, all or none, through `fileWriting.ts` under the lock of its real path; the server's config file is loaded at once; only over the version the caller read when it sends `expectedSha256`, which an MCP key must; answers a unified diff; `dryRun` writes nothing, and neither do edits that leave the text as it was; logs `file_edited`)
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import {
  FILE_EDIT_DIFF_MAX_BYTES,
  FILE_EDIT_MAX_EDITS,
  type FileEditBody,
} from '@karmaniverous/jeeves-server-core';

import {
  Conflict,
  InvalidRequest,
  NotAFile,
  NotFound,
} from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { isMcpIdentity } from '../../auth/mcpIdentity.js';
import { getConfig } from '../../config/index.js';
import { logDoneEvent } from '../../services/doneEvents.js';
import { sha256Of } from '../../util/fileSha256.js';
import { getRoots } from '../../util/platform.js';
import { withRealFileLock } from '../../util/realFileLock.js';
import { requireWholeText } from './fileContentReading.js';
import { unifiedDiff } from './fileEditDiff.js';
import { applyEditsInTurns, EditMismatch } from './fileEditText.js';
import { writeExistingFile } from './fileWriting.js';
import { actorOf, browseUrl } from './pathOperationContext.js';
import { fsPathOf } from './routePath.js';
import { requireInScope, requireInsider } from './scopeGuard.js';

/** Decodes UTF-8 strictly, keeping a byte order mark as a character. */
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/**
 * A file's text, which must be valid UTF-8 (Decision 106). A byte order
 * mark stays in the text, so it is written back.
 *
 * @param bytes - The file's bytes.
 * @returns The text.
 * @throws `SERVER_INVALID_REQUEST` (400) for bytes that are not UTF-8.
 */
export function decodeUtf8(bytes: Buffer): string {
  try {
    return UTF8.decode(bytes);
  } catch {
    throw new InvalidRequest(
      'The file is not valid UTF-8 text, so it cannot be edited in place: use downloadLink to get it',
    );
  }
}

/** What an edit made of a file. */
interface Edited {
  /** The edited text's bytes. */
  bytes: Buffer;
  /** The unified diff. */
  diff: string;
  /** Whether the diff was cut. */
  diffTruncated: boolean;
  /** False when the edits left the text as it was. */
  changed: boolean;
}

/**
 * Apply a body's edits to the file at `real` (under its lock): check its
 * kind, size, hash and encoding, then every edit.
 *
 * @param real - The file's real path.
 * @param name - Its browse path, for the diff.
 * @param body - The request body.
 * @returns The edited bytes and the diff.
 * @throws `SERVER_NOT_FOUND` (404), `SERVER_NOT_A_FILE` (400),
 *   `SERVER_UNSUPPORTED_MEDIA` (415), `SERVER_TOO_LARGE` (413),
 *   `SERVER_CONFLICT` (409) or `SERVER_INVALID_REQUEST` (400).
 */
async function editFile(
  real: string,
  name: string,
  body: FileEditBody,
): Promise<Edited> {
  const stat = await fs.promises.stat(real).catch(() => null);
  if (!stat) throw new NotFound('File not found');
  if (!stat.isFile()) throw new NotAFile('Can only edit files');
  requireWholeText(real, stat.size);
  const current = await fs.promises.readFile(real);
  if (
    body.expectedSha256 !== undefined &&
    sha256Of(current) !== body.expectedSha256.toLowerCase()
  )
    throw new Conflict(
      'The file changed since it was read, so nothing was written: read it again (fileContent, with find or startLine for a large file) and edit with the new sha256',
    );
  const original = decodeUtf8(current);
  try {
    const { text, regions } = await applyEditsInTurns(original, body.edits);
    const { diff, truncated } = unifiedDiff(
      name,
      original,
      text,
      regions,
      FILE_EDIT_DIFF_MAX_BYTES,
    );
    return {
      bytes: Buffer.from(text, 'utf8'),
      diff,
      diffTruncated: truncated,
      changed: text !== original,
    };
  } catch (error) {
    if (error instanceof EditMismatch) throw new InvalidRequest(error.message);
    throw error;
  }
}

/**
 * The reply for edits made, or that would be.
 *
 * @param path - The file's browse path.
 * @param edited - What the edits made.
 * @returns The reply.
 */
const replyOf = (
  path: string,
  { bytes, diff, diffTruncated }: Edited,
): {
  path: string;
  size: number;
  sha256: string;
  diff: string;
  diffTruncated: boolean;
} => ({
  path,
  size: bytes.length,
  sha256: sha256Of(bytes),
  diff,
  diffTruncated,
});

/**
 * `fileEdit`: change parts of an existing text file (insiders, in scope).
 * The body is validated by the catalog.
 */
export const fileEditHandlers: HandlersFor<'fileEdit'> = {
  fileEdit: async ({ params, body }, request) => {
    requireInsider(request);
    const reqPath = params['*'];
    // Defence in depth: the access hook also enforces scopes.
    requireInScope(request, reqPath);
    const resolved = fsPathOf(reqPath, getRoots(getConfig().roots));
    // Each edit searches the whole file under its lock (Decision 121).
    if (body.edits.length > FILE_EDIT_MAX_EDITS)
      throw new InvalidRequest(
        `${String(body.edits.length)} edits, over the limit of ${String(FILE_EDIT_MAX_EDITS)} in one call: send them in several calls, each with the sha256 the last one answered`,
      );
    if (
      body.expectedSha256 === undefined &&
      isMcpIdentity(request.access?.identity)
    )
      throw new InvalidRequest(
        'expectedSha256 is required with an MCP key: send the sha256 fileContent returned when you read the file',
      );
    const name = browseUrl(reqPath);
    if (body.dryRun) {
      const preview = await withRealFileLock(resolved, (real) =>
        editFile(real, name, body),
      );
      return ok({ ...replyOf(name, preview), dryRun: true as const });
    }
    // Read, checked and written under the lock every write to the file
    // takes, on its real path (Decision 112): no other write lands between
    // the hash check and the rename.
    const { result: edited, configReport } = await writeExistingFile(
      resolved,
      request.log,
      async (real, replace) => {
        const result = await editFile(real, name, body);
        // Edits that leave the text as it was (they undo each other, or
        // differ from it only in line endings the file already has) write
        // nothing.
        if (result.changed) await replace(result.bytes);
        return result;
      },
    );
    const reply = { ...replyOf(name, edited), ...configReport };
    if (!edited.changed) return ok(reply);
    // After the file was replaced, so a log that can't be written never
    // fails the edit (`doneEvents.ts`).
    logDoneEvent({
      kind: 'file_edited',
      actor: actorOf(request),
      path: reply.path,
      size: reply.size,
      sha256: reply.sha256,
      edits: body.edits.length,
    });
    return ok(reply);
  },
};
