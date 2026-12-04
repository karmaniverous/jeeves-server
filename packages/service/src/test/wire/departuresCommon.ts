/**
 * Shared parts of the wire departure lists: the departure shape every `departures*.ts` module uses. The 3.16 decision-citation constants are gone with the 3.16 departures they documented (the baseline is 3.16.1 itself); later 3.17 tasks add their own citation constants beside the departures they allow. Pure data.
 *
 * @packageDocumentation
 */

/** #283 (non-breaking, T3): diagram export formats are what the host can produce. */
export const D283_FORMATS =
  'next-version.md Non-breaking #283: a diagram export route answers 400 SERVER_EXPORT_UNSUPPORTED for a format its engine cannot produce on this host (never SVG under the requested name), and /status export lists are computed from what the export routes accept';

/** #294 (non-breaking item, T3): link-info lists every archive format. */
export const D294_TAR =
  'next-version.md Non-breaking #294 (part): link-info lists tar beside zip for a directory, as /api/export accepts both';

/** #294 (non-breaking item, T4): the OAuth callback page carries the branding name. */
export const D294_OAUTH_TITLE =
  'next-version.md Non-breaking #294 (part): the OAuth callback page title uses branding.name instead of a hard-coded "Jeeves Server"';

/** #299 (non-breaking, T4): in-app links keep a plain share's query. */
export const D299_SHARE_LINKS =
  'next-version.md Non-breaking #299: breadcrumbs and other in-app links keep the share query under a plain outsider share, so links in a rendered document to pages the share covers carry its key';

/** #298 (non-breaking, T4, Decision 74): authStatus says who is an admin. */
export const D298_IS_ADMIN =
  'next-version.md Decision 74 and Non-breaking #298: authStatus gains optional isAdmin, so the web UI offers Event links only to admins';

/** #286 (non-breaking, T5): block edits keep line endings, count rendered checkboxes, never create files. */
export const D286_MUTATIONS =
  'next-version.md Non-breaking #286: block edits keep CRLF, toggle-checkbox counts only rendered checkboxes (not task syntax in code fences), insert-block on a missing file is 404';

/** T7 (next-api.md Config keys, Decisions 53 and 87): the running config reports the 3.17 settings, without eventsLog. */
export const T7_CONFIG_KEYS =
  'next-api.md Config keys and Decision 53: the 3.17 config keys are optional with defaults, and the running config that GET /config and a config apply report carries them (mcp, files, diagrams, browse) after every 3.16.1 field; Decision 87 merged the webhook events log into the event log, so eventsLog is gone';

/** Decision 78 (T16a): text replies of fileContent and fileWrite replies carry sha256. */
export const D78_SHA256 =
  "next-version.md Decision 78 (next-api.md Changed entries): fileContent's text replies gain sha256, the hex SHA-256 of the file's bytes on disk, and fileWrite's reply gains the sha256 of the bytes written, so a client writes only over the version it read";

/** Decision 89 (T30, #351 finding 30): fileWrite answers the browse path. */
export const D89_FILE_WRITE_PATH =
  "next-version.md Decision 89 (T22 finding 30; next-api.md Changed entries): fileWrite's reply carries the browse path of the file written, as every other reply does, instead of its file system path, which showed the host's layout";

/** One approved departure. */
export interface WireDeparture {
  /** What the branch base sent, and why it changes. */
  before: string;
  /** The spec decision or design section that allows it. */
  allowedBy: string;
  /** HTTP status of the new reply. */
  status: number;
  /**
   * SHA-256 of the new normalised record (`JSON.stringify` of what
   * `runScenario` returns), so a later change to a departed reply fails
   * like a change to any other.
   */
  recordSha256: string;
  /** The `code` of the new standard error body (error replies only). */
  code?: string;
}
