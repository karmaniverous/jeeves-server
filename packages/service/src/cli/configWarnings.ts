/**
 * What `config validate` adds to jeeves' own command (3.22 Design 8, 3.24 Design 1): after the verdict, one warning for each deprecated setting the file still holds, whether or not it is valid, and for a valid file one for each scope that doesn't do what it seems to. Reads the config file; writes to stderr.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';

import {
  deprecatedSettingWarning,
  readConfigSettings,
} from '../config/deprecatedSettings.js';
import { buildRuntimeConfig } from '../config/resolve.js';
import { jeevesConfigSchema } from '../config/schema.js';
import {
  configFileReadWarnings,
  pageDenyWarnings,
} from '../config/scopeWarnings.js';

/**
 * Print the warnings about a config file. A file that can't be read as a
 * JSON object gets none: the command has said why.
 *
 * @param file - The config file validated.
 */
export function printConfigWarnings(file: string): void {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return;
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return;
  const { prepared, deprecated } = readConfigSettings(
    raw as Record<string, unknown>,
  );
  const { data } = jeevesConfigSchema.safeParse(prepared);
  const warnings = [
    ...deprecated.map((setting) => deprecatedSettingWarning(setting, file)),
    ...(data
      ? [
          ...pageDenyWarnings(data),
          ...configFileReadWarnings(buildRuntimeConfig(data, '', file)),
        ]
      : []),
  ];
  for (const warning of warnings) console.warn(`Warning: ${warning}`);
}
