/**
 * What `config validate` adds to jeeves' own command (3.22 Design 8): after the verdict, one warning for each deprecated setting the file still holds, whether or not it is valid. Reads the config file; writes to stderr.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';

import {
  deprecatedSettingWarning,
  readConfigSettings,
} from '../config/deprecatedSettings.js';

/**
 * Warn of each deprecated setting in a config file. A file that can't be
 * read as a JSON object gets no warning: the command has said why.
 *
 * @param file - The config file validated.
 */
export function warnDeprecatedSettings(file: string): void {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return;
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return;
  const { deprecated } = readConfigSettings(raw as Record<string, unknown>);
  for (const setting of deprecated)
    console.warn(`Warning: ${deprecatedSettingWarning(setting, file)}`);
}
