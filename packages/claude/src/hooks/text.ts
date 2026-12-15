/**
 * The hooks' texts: the Markdown templates in `content/hooks/`, filled in with `{{name}}` values, and the corpus description quoted. Pure; the templates are bundled into the hook script.
 *
 * @packageDocumentation
 */

import browsePath from '../../content/hooks/browse-path.md';
import corpus from '../../content/hooks/corpus.md';
import failureCloud from '../../content/hooks/failure-cloud.md';
import failureLocal from '../../content/hooks/failure-local.md';
import fetchDenied from '../../content/hooks/fetch-denied.md';
import pathDelete from '../../content/hooks/path-delete.md';
import pathMove from '../../content/hooks/path-move.md';
import pathRename from '../../content/hooks/path-rename.md';
import reminder from '../../content/hooks/reminder.md';
import researcherDenied from '../../content/hooks/researcher-denied.md';
import serverRange from '../../content/hooks/server-range.md';
import thread from '../../content/hooks/thread.md';
import updateCloud from '../../content/hooks/update-cloud.md';
import updateLocal from '../../content/hooks/update-local.md';

/** The templates, by name. */
export const TEMPLATES = {
  browsePath,
  corpus,
  failureCloud,
  failureLocal,
  fetchDenied,
  pathDelete,
  pathMove,
  pathRename,
  reminder,
  researcherDenied,
  serverRange,
  thread,
  updateCloud,
  updateLocal,
} as const;

/** A template's name. */
export type TemplateName = keyof typeof TEMPLATES;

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

/**
 * A template filled in, by {@link fillTemplate}.
 *
 * @param name - The template.
 * @param values - The values, by name.
 * @returns The text.
 */
export const fill = (
  name: TemplateName,
  values: Readonly<Record<string, string>>,
): string => fillTemplate(TEMPLATES[name], values);

/**
 * Text as a Markdown quote, each line prefixed with `> `.
 *
 * @param text - The text.
 * @returns The quote.
 */
export const quote = (text: string): string =>
  text
    .trim()
    .split(/\r?\n/)
    .map((line) => (line.trim() === '' ? '>' : `> ${line}`))
    .join('\n');
