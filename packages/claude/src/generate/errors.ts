/**
 * The error `generate()` and `generateAdmin()` throw when they refuse to build: a code the server can show on its dashboard, and a message naming the cause. No I/O.
 *
 * @packageDocumentation
 */

/** Why a generator refused. */
export type GenerateErrorCode =
  /** No `publicUrl`, or not an HTTPS URL. */
  | 'NO_PUBLIC_URL'
  /** The inputs don't have the shape the generator takes. */
  | 'INVALID_INPUTS'
  /** A file the package must carry is missing from `packageFiles`. */
  | 'MISSING_PACKAGE_FILE'
  /** `toolsFiles` isn't a built `@karmaniverous/jeeves-tools` with its skills. */
  | 'INVALID_TOOLS'
  /** jeeves-tools' version is outside the range this package supports. */
  | 'TOOLS_OUT_OF_RANGE'
  /** Two skills of one name. */
  | 'DUPLICATE_SKILL'
  /** A zip is over claude.ai's upload limits. */
  | 'OVER_LIMITS';

/** A generator's refusal: the server keeps serving its last good build. */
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
