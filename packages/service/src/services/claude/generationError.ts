/**
 * How a plugin build reports: the log it writes to, and a failed build as the Connect page shows it. Pure.
 *
 * @packageDocumentation
 */

/** Where generation reports. */
export interface ClaudeLogger {
  info(message: string): void;
  warn(message: string): void;
}

/** A failed generation, for the dashboard. */
export interface GenerationError {
  /** `GenerateError`'s code, or the service's own (such as `WRITE_FAILED`). */
  code: string;
  /** What went wrong. */
  message: string;
  /** When (ISO). */
  at: string;
}

/**
 * The code of a generation failure.
 *
 * @param error - What was thrown.
 * @returns `GenerateError`'s code, else `WRITE_FAILED`.
 */
export const codeOf = (error: unknown): string =>
  error instanceof Error && error.name === 'GenerateError' && 'code' in error
    ? String(error.code)
    : 'WRITE_FAILED';
