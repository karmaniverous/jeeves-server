/**
 * The PR review hooks' texts: the Markdown templates in `content/review/`, filled in with the skill and the pull request. Pure; the templates are bundled into the hook script.
 *
 * @packageDocumentation
 */

import readyDenied from '../../content/review/ready-denied.md';
import reminder from '../../content/review/reminder.md';
import reminderReady from '../../content/review/reminder-ready.md';
import { fillTemplate } from '../hooks/template.js';

/**
 * The reminder after a pull request is opened.
 *
 * @param skill - The enforced skill.
 * @param url - The pull request.
 * @param ready - It was opened ready for review, not as a draft, so it goes
 *   back to draft first (Decision 73).
 * @returns The text.
 */
export const reminderText = (
  skill: string,
  url: string,
  ready: boolean,
): string => fillTemplate(ready ? reminderReady : reminder, { skill, url });

/**
 * Why marking a pull request ready was refused.
 *
 * @param skill - The enforced skill.
 * @returns The text.
 */
export const readyDeniedText = (skill: string): string =>
  fillTemplate(readyDenied, { skill });
