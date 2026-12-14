/**
 * What the MCP text says about this instance (spec 3.20 Design 5; Claude plugin spec Decisions 22, 61): the instructions' first line names `branding.name` and the public host, so the tools of two connected instances can be told apart; and `server_guide`'s **This instance** section is the operator's `claude.orientationFile`, read on every call (a missing or unreadable file leaves the section out, with a warning). Reads the orientation file.
 *
 * @packageDocumentation
 */

import fs from 'node:fs/promises';

import type { ContentLogger } from '@karmaniverous/jeeves';
import { DEFAULT_BRANDING } from '@karmaniverous/jeeves-server-core';

import { errorText } from '../util/errorText.js';

/** The parts of the runtime config the MCP text reads. */
export interface McpInstance {
  /** `branding.name`. */
  branding?: { name: string };
  /** The public URL, when set. */
  publicUrl?: string;
  /** `claude.orientationFile`, when set. */
  claude?: { orientationFile?: string };
}

/** The heading of the orientation section in `server_guide`. */
export const ORIENTATION_HEADING = '## This instance';

/**
 * The instance's name: `branding.name`, or the default.
 *
 * @param instance - The config.
 * @returns The name.
 */
export const brandingName = (instance: McpInstance): string =>
  instance.branding?.name ?? DEFAULT_BRANDING.name;

/**
 * The instance as people see it: its name and public host (without a
 * port, as the plugin's `publicHost`), or its name alone without
 * `publicUrl`.
 *
 * @param instance - The config.
 * @returns For example `Jeeves (jeeves.example.com)`.
 */
export function instanceLabel(instance: McpInstance): string {
  const name = brandingName(instance);
  const host = instance.publicUrl
    ? URL.parse(instance.publicUrl)?.hostname
    : undefined;
  return host ? `${name} (${host})` : name;
}

/**
 * The instructions' first line: the instance's name and public host.
 *
 * @param instance - The config.
 * @returns For example `This connector is Jeeves (jeeves.example.com).`
 */
export const instanceLine = (instance: McpInstance): string =>
  `This connector is ${instanceLabel(instance)}.`;

/**
 * `server_guide`'s **This instance** section, from the orientation file.
 *
 * @param instance - The config.
 * @param logger - Where a missing or unreadable file is reported.
 * @returns The section, or `undefined` when there is none to show.
 */
export async function orientationSection(
  instance: McpInstance,
  logger: ContentLogger,
): Promise<string | undefined> {
  const file = instance.claude?.orientationFile;
  if (!file) return undefined;
  let text: string;
  try {
    text = (await fs.readFile(file, 'utf8')).trim();
  } catch (err) {
    logger.warn(
      `claude.orientationFile ${file} is unreadable (${errorText(err)}); server_guide has no This instance section`,
    );
    return undefined;
  }
  return text ? `${ORIENTATION_HEADING}\n\n${text}` : undefined;
}
