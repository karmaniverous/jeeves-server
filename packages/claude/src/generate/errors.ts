/**
 * The error `generate()` throws when it refuses to build: a code the server can show on its dashboard, and a message naming the cause. No I/O.
 *
 * @packageDocumentation
 */

/** Why `generate()` refused. */
export type GenerateErrorCode =
  /** No `publicUrl`, or not an HTTPS URL. */
  | 'NO_PUBLIC_URL'
  /** The inputs don't have the shape `generate()` takes. */
  | 'INVALID_INPUTS'
  /** A file the package must carry is missing from `packageFiles`. */
  | 'MISSING_PACKAGE_FILE'
  /** Two skills of one name. */
  | 'DUPLICATE_SKILL'
  /** A zip is over claude.ai's upload limits. */
  | 'OVER_LIMITS';

/** A refusal of `generate()`: the server keeps serving its last good build. */
export class GenerateError extends Error {
  /** Why it refused. */
  readonly code: GenerateErrorCode;

  /**
   * @param code - Why it refused.
   * @param message - What to show the operator.
   */
  constructor(code: GenerateErrorCode, message: string) {
    super(message);
    this.name = 'GenerateError';
    this.code = code;
  }
}
