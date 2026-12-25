/**
 * The `jeeves-admin` hooks' texts: the Markdown templates in `content/admin/`, filled in. Pure; the templates are bundled into the hook script.
 *
 * @packageDocumentation
 */

import asked from '../../content/admin/asked.md';
import copyExtra from '../../content/admin/copy-extra.md';
import copyExtraManual from '../../content/admin/copy-extra-manual.md';
import copyMissing from '../../content/admin/copy-missing.md';
import copyOther from '../../content/admin/copy-other.md';
import copyThere from '../../content/admin/copy-there.md';
import guard from '../../content/admin/guard.md';
import installFailed from '../../content/admin/install-failed.md';
import installShadowed from '../../content/admin/install-shadowed.md';
import local from '../../content/admin/local.md';
import nodeCloud from '../../content/admin/node-cloud.md';
import nodeLocal from '../../content/admin/node-local.md';
import notReadyLocal from '../../content/admin/not-ready-local.md';
import ready from '../../content/admin/ready.md';
import signInCloud from '../../content/admin/sign-in-cloud.md';
import update from '../../content/admin/update.md';
import updatePolicy from '../../content/admin/update-policy.md';
import { fillTemplate } from '../hooks/template.js';

/** The templates, by name. */
export const ADMIN_TEMPLATES = {
  asked,
  copyExtra,
  copyExtraManual,
  copyMissing,
  copyOther,
  copyThere,
  guard,
  installFailed,
  installShadowed,
  local,
  nodeCloud,
  nodeLocal,
  notReadyLocal,
  ready,
  signInCloud,
  update,
  updatePolicy,
} as const;

/**
 * A template filled in, by {@link fillTemplate}.
 *
 * @param name - The template.
 * @param values - The values, by name.
 * @returns The text.
 */
export const fill = (
  name: keyof typeof ADMIN_TEMPLATES,
  values: Readonly<Record<string, string>>,
): string => fillTemplate(ADMIN_TEMPLATES[name], values);
