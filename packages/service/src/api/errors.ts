/**
 * Every error jeeves-server means a caller to see, as a jeeves `defineError` class (#315, Decision 4): a `SERVER_*` code from core's `SERVER_ERROR_CODES`, the status core's `SERVER_ERROR_STATUS` gives it and a caller-facing message. `registerErrorHandlers` (and, from T9, jeeves' catalog scope) sends them as Fastify's standard error body `{ statusCode, code, error, message }`; anything else thrown is a logged, masked 500 with no code. Pure.
 *
 * @remarks
 * Classes whose message is `%s` take it as their one argument, so each
 * route keeps the message it has always sent; the others carry a fixed
 * message. Never put internals (file system paths, hosts, credentials,
 * library error text) in a message, and cap anything the caller supplied
 * with {@link capArg}.
 *
 * @packageDocumentation
 */

import { defineError } from '@karmaniverous/jeeves/fastify';
import {
  SERVER_ERROR_STATUS,
  type ServerErrorCode,
} from '@karmaniverous/jeeves-server-core';

/** Longest caller-supplied `%s` argument a message carries. */
export const MESSAGE_ARG_MAX = 300;

/**
 * Cap a caller-supplied message argument at {@link MESSAGE_ARG_MAX}
 * characters (code points, so a surrogate pair is never split; an ellipsis
 * marks a cut). Pure.
 *
 * @param value - The argument.
 * @returns It, at most {@link MESSAGE_ARG_MAX} characters long.
 */
export function capArg(value: string): string {
  const chars = Array.from(value);
  return chars.length <= MESSAGE_ARG_MAX
    ? value
    : `${chars.slice(0, MESSAGE_ARG_MAX - 1).join('')}…`;
}

/**
 * Define the error class of a code, with the status core gives it.
 *
 * @param code - The error code.
 * @param message - The message, `%s` where an argument goes.
 * @returns The error class.
 */
const serverError = (code: ServerErrorCode, message: string) =>
  defineError(code, message, SERVER_ERROR_STATUS[code]);

/** No valid credential for the route; `%s` says which one was expected. */
export const Unauthorized = serverError('SERVER_UNAUTHORIZED', '%s');

/**
 * The caller is known but may not use the route or path: an admin route, an
 * MCP key on an entry without `mcpKey`, a non-session identity on a
 * `sessionOnly` entry, a protected path.
 */
export const Forbidden = serverError('SERVER_FORBIDDEN', '%s');

/** A path outside the caller's scopes. */
export const OutOfScope = serverError(
  'SERVER_OUT_OF_SCOPE',
  'Path is outside your access scope',
);

/** A path the caller's scopes allow, but not at the level the call needs. */
export const LevelMissing = serverError(
  'SERVER_OUT_OF_SCOPE',
  'This needs %s access, and your access scope gives only %s here',
);

/** An event or record of an insider whose own `deny` covers `/event`. */
export const EventsDenied = serverError(
  'SERVER_OUT_OF_SCOPE',
  'This server is set not to take events, records or transcripts from you: your own entry in its config denies /event. Its administrator can change that.',
);

/** A share credential on a route that needs an insider. */
export const InsiderRequired = serverError('SERVER_INSIDER_REQUIRED', '%s');

/** An empty path, a `..` segment, a path that must be absolute, or a refused name. */
export const InvalidPath = serverError('SERVER_INVALID_PATH', '%s');

/** Nothing there: file, directory, page, route or credential. */
export const NotFound = serverError('SERVER_NOT_FOUND', '%s');

/** A file route (`downloadLink` included) addressed a directory. */
export const NotAFile = serverError('SERVER_NOT_A_FILE', '%s');

/** A directory route addressed a file. */
export const NotADirectory = serverError('SERVER_NOT_A_DIRECTORY', '%s');

/** No export in that format for that path. */
export const ExportUnsupported = serverError('SERVER_EXPORT_UNSUPPORTED', '%s');

/** The document or diagram did not render. */
export const ExportFailed = serverError('SERVER_EXPORT_FAILED', '%s');

/** The directory exceeds `maxZipSizeMb`; the arguments are both sizes in MB. */
export const ArchiveTooLarge = serverError(
  'SERVER_ARCHIVE_TOO_LARGE',
  'Directory too large for archive export (%sMB, max %sMB)',
);

/** No usable Chrome for an export. */
export const ChromeUnavailable = serverError(
  'SERVER_CHROME_UNAVAILABLE',
  'Export unavailable: Chrome could not be started (check chromePath)',
);

/** jeeves-watcher failed or could not be reached. */
export const WatcherUnavailable = serverError(
  'SERVER_WATCHER_UNAVAILABLE',
  '%s',
);

/** jeeves-runner could not be reached. */
export const RunnerUnavailable = serverError(
  'SERVER_RUNNER_UNAVAILABLE',
  'Runner unreachable',
);

/** Key rotation with a machine key: machine seeds rotate through config. */
export const MachineKeyNotRotatable = serverError(
  'SERVER_MACHINE_KEY_NOT_ROTATABLE',
  'Machine keys are rotated in the server config, not through this route',
);

/** The server has no `_internal` key, which the route needs. */
export const InternalKeyMissing = serverError(
  'SERVER_INTERNAL_KEY_MISSING',
  'Unavailable: no _internal key is configured',
);

/** A change raced another change to the same file, or its target exists. */
export const Conflict = serverError('SERVER_CONFLICT', '%s');

/** Sign-in refused for that account; `%s` names the reason (#304). */
export const SignInRejected = serverError('SERVER_SIGN_IN_REJECTED', '%s');

/** A request field the route checks itself is missing or invalid. */
export const InvalidRequest = serverError('SERVER_INVALID_REQUEST', '%s');

/**
 * The feature the route serves is not configured on this server (OAuth, a
 * public origin for download links, Java for PlantUML renders).
 */
export const NotConfigured = serverError('SERVER_NOT_CONFIGURED', '%s');

/** A stored OAuth credential expired and could not be refreshed. */
export const OAuthRefreshFailed = serverError(
  'SERVER_OAUTH_REFRESH_FAILED',
  'Re-authorization required',
);

/**
 * A destructive operation without `userConfirmed: true` (Decision 44);
 * `%s` says nothing was done, what would happen, and the next step.
 */
export const ConfirmationRequired = serverError(
  'SERVER_CONFIRMATION_REQUIRED',
  '%s',
);

/** A file the route can't return in the asked form; `%s` names `downloadLink`. */
export const UnsupportedMedia = serverError('SERVER_UNSUPPORTED_MEDIA', '%s');

/** Content over a size limit the route checks itself; `%s` names the limit. */
export const TooLarge = serverError('SERVER_TOO_LARGE', '%s');

/**
 * An operation that failed part-way (Decision 55); `%s` lists what was done
 * and what is left.
 */
export const Incomplete = serverError('SERVER_INCOMPLETE', '%s');
