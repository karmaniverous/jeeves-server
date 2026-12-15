/**
 * Parses JSON text without throwing, for the hooks' inputs and files. Pure, and free of dependencies, so that the Node check can use it.
 *
 * @packageDocumentation
 */

/**
 * JSON text's value.
 *
 * @param text - The text.
 * @returns Its value, or `undefined` when it isn't JSON.
 */
export const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};
