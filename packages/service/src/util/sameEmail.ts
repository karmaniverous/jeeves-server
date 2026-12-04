/**
 * Insider emails compare without case everywhere (config keys, resolved
 * insiders, sessions): the one rule, in one place (T30, #351 finding 18).
 * Pure.
 *
 * @packageDocumentation
 */

/**
 * True when two emails name the same insider.
 *
 * @param a - An email, any case.
 * @param b - Another.
 * @returns Whether they match, case aside.
 */
export const sameEmail = (a: string, b: string): boolean =>
  a.toLowerCase() === b.toLowerCase();
