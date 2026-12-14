/**
 * The text of a thrown value for a log line or an operator message: an `Error`'s message, anything else as a string. Pure.
 *
 * @packageDocumentation
 */

/**
 * The text of a thrown value.
 *
 * @param error - What was thrown.
 * @returns Its message.
 */
export const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
