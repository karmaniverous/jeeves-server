/**
 * The hooks' texts: the Markdown templates in `content/hooks/`, filled in with `{{name}}` values, and the corpus description quoted. Pure; the templates are bundled into the hook script.
 *
 * @packageDocumentation
 */

import browsePath from '../../content/hooks/browse-path.md';
import corpus from '../../content/hooks/corpus.md';
import failureCloud from '../../content/hooks/failure-cloud.md';
import failureLocal from '../../content/hooks/failure-local.md';
import failurePass from '../../content/hooks/failure-pass.md';
import fetchDenied from '../../content/hooks/fetch-denied.md';
import pathDelete from '../../content/hooks/path-delete.md';
import pathMove from '../../content/hooks/path-move.md';
import pathRename from '../../content/hooks/path-rename.md';
import reminder from '../../content/hooks/reminder.md';
import researcherDenied from '../../content/hooks/researcher-denied.md';
import serverRange from '../../content/hooks/server-range.md';
import sharing from '../../content/hooks/sharing.md';
import sharingAnswered from '../../content/hooks/sharing-answered.md';
import sharingArgs from '../../content/hooks/sharing-args.md';
import sharingArgsClaude from '../../content/hooks/sharing-args-claude.md';
import sharingArgsNamed from '../../content/hooks/sharing-args-named.md';
import sharingArgsUnattended from '../../content/hooks/sharing-args-unattended.md';
import sharingAsk from '../../content/hooks/sharing-ask.md';
import sharingAskAgain from '../../content/hooks/sharing-ask-again.md';
import sharingAskMany from '../../content/hooks/sharing-ask-many.md';
import sharingBlocked from '../../content/hooks/sharing-blocked.md';
import sharingBlockedHelp from '../../content/hooks/sharing-blocked-help.md';
import sharingByMachine from '../../content/hooks/sharing-by-machine.md';
import sharingCheck from '../../content/hooks/sharing-check.md';
import sharingChoice from '../../content/hooks/sharing-choice.md';
import sharingChoiceDefault from '../../content/hooks/sharing-choice-default.md';
import sharingDenied from '../../content/hooks/sharing-denied.md';
import sharingNoTool from '../../content/hooks/sharing-no-tool.md';
import sharingNotConnected from '../../content/hooks/sharing-not-connected.md';
import sharingOff from '../../content/hooks/sharing-off.md';
import sharingOn from '../../content/hooks/sharing-on.md';
import sharingOpen from '../../content/hooks/sharing-open.md';
import sharingOutbox from '../../content/hooks/sharing-outbox.md';
import sharingOutboxRead from '../../content/hooks/sharing-outbox-read.md';
import sharingOutboxStopped from '../../content/hooks/sharing-outbox-stopped.md';
import sharingParentLine from '../../content/hooks/sharing-parent-line.md';
import thread from '../../content/hooks/thread.md';
import updateCloud from '../../content/hooks/update-cloud.md';
import updateLocal from '../../content/hooks/update-local.md';
import { fillTemplate } from './template.js';

/** The templates, by name. */
export const TEMPLATES = {
  browsePath,
  corpus,
  failureCloud,
  failureLocal,
  failurePass,
  fetchDenied,
  pathDelete,
  pathMove,
  pathRename,
  reminder,
  researcherDenied,
  serverRange,
  sharing,
  sharingAnswered,
  sharingArgs,
  sharingArgsClaude,
  sharingArgsNamed,
  sharingArgsUnattended,
  sharingAsk,
  sharingAskAgain,
  sharingAskMany,
  sharingBlocked,
  sharingBlockedHelp,
  sharingByMachine,
  sharingCheck,
  sharingChoice,
  sharingChoiceDefault,
  sharingDenied,
  sharingNoTool,
  sharingNotConnected,
  sharingOff,
  sharingOn,
  sharingOpen,
  sharingOutbox,
  sharingOutboxRead,
  sharingOutboxStopped,
  sharingParentLine,
  thread,
  updateCloud,
  updateLocal,
} as const;

/** A template's name. */
export type TemplateName = keyof typeof TEMPLATES;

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
