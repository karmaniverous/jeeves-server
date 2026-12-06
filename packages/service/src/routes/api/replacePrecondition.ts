/**
 * The precondition of `fileUpload`'s replace mode (#359; Decision 96): the hash of the version a `replace=1` upload may replace, from `If-Match: <sha256>` (quoted or not) or the `expectedSha256` query parameter. Pure, so the upload hook can refuse a replace without one before its body is read.
 *
 * @packageDocumentation
 */

import { InvalidRequest } from '../../api/errors.js';

/** A hex SHA-256 digest. */
const SHA256 = /^[0-9a-f]{64}$/i;

/** `If-Match` with one entity tag: a hex SHA-256, quoted or bare. */
const ENTITY_TAG = /^(?:"([0-9a-f]{64})"|([0-9a-f]{64}))$/i;

/**
 * What `fileUpload`'s query carries for a replace, as sent: a field sent
 * twice arrives as an array.
 */
export interface ReplaceQuery {
  /** `1` for a replace. */
  replace?: unknown;
  /** The precondition, when not sent as `If-Match`. */
  expectedSha256?: unknown;
}

/**
 * The hash an `If-Match` header names.
 *
 * @param header - The header.
 * @returns The lowercase hash, or undefined without the header.
 * @throws `SERVER_INVALID_REQUEST` (400) for anything but one hex SHA-256.
 */
function ifMatchSha(header: string | string[] | undefined): string | undefined {
  if (header === undefined) return undefined;
  const match =
    typeof header === 'string' ? ENTITY_TAG.exec(header.trim()) : null;
  const tag = match?.[1] ?? match?.[2];
  if (tag === undefined)
    throw new InvalidRequest(
      'If-Match must be the sha256 of the file being replaced (64 hex digits), as fileContent returns it',
    );
  return tag.toLowerCase();
}

/**
 * The precondition of a replace: the hash of the version it may replace.
 * Read from the raw query too, so the upload hook can refuse an upload
 * before its body is read.
 *
 * @param query - The query (`replace`, `expectedSha256`).
 * @param ifMatch - The `If-Match` header.
 * @returns The lowercase hash for a replace; undefined for a create (which
 *   ignores both, as 3.17 did).
 * @throws `SERVER_INVALID_REQUEST` (400) for a replace without a
 *   precondition, with a malformed one, or with two that differ.
 */
export function replacePrecondition(
  query: ReplaceQuery,
  ifMatch: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(query.replace))
    throw new InvalidRequest('replace is sent once, as replace=1');
  if (query.replace !== '1') return undefined;
  const fromHeader = ifMatchSha(ifMatch);
  const { expectedSha256 } = query;
  if (
    expectedSha256 !== undefined &&
    (typeof expectedSha256 !== 'string' || !SHA256.test(expectedSha256))
  )
    throw new InvalidRequest('expectedSha256 is sent once, as 64 hex digits');
  const fromQuery = expectedSha256?.toLowerCase();
  if (fromHeader && fromQuery && fromHeader !== fromQuery)
    throw new InvalidRequest(
      'If-Match and expectedSha256 name different versions: send one',
    );
  const sha = fromHeader ?? fromQuery;
  if (sha === undefined)
    throw new InvalidRequest(
      'replace=1 needs the sha256 of the file being replaced, as If-Match: <sha256> or expectedSha256, so a file changed meanwhile is never overwritten; nothing was written',
    );
  return sha;
}
