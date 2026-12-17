/**
 * Filling in the hooks' Markdown templates. Pure, and free of imports, so that the Node check's script, which runs on any Node, can use it without the other templates.
 *
 * @packageDocumentation
 */

/**
 * A template's text filled in: each `{{name}}` replaced by its value, the
 * text trimmed. A name without a value is left as it is.
 *
 * @param template - The template's text.
 * @param values - The values, by name.
 * @returns The text.
 */
export const fillTemplate = (
  template: string,
  values: Readonly<Record<string, string>>,
): string =>
  template
    .trim()
    .replace(/\{\{(\w+)\}\}/g, (match, key: string) =>
      Object.hasOwn(values, key) ? values[key] : match,
    );
