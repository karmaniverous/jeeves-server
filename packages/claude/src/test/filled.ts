/**
 * What a hook should say, for the tests: the Markdown template filled in, so that no test repeats its wording. Test support only.
 *
 * @packageDocumentation
 */

import { fillTemplate } from '../hooks/template.js';

/**
 * A template filled in with exactly the names it has. A hook's text that
 * equals it is the right message, with these values in it.
 *
 * @param template - The template's text.
 * @param values - The values, by name.
 * @returns The text.
 * @throws When the template has a name without a value, or lacks one given.
 */
export const filled = (
  template: string,
  values: Readonly<Record<string, string>> = {},
): string => {
  const sorted = (names: Iterable<string>) => [...new Set(names)].sort().join();
  const has = sorted([...template.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]));
  const given = sorted(Object.keys(values));
  if (has !== given)
    throw new Error(`The template has the names "${has}", not "${given}".`);
  return fillTemplate(template, values);
};
