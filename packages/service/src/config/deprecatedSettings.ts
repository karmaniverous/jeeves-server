/**
 * What the service says about a deprecated setting still in its config file (Decision 215): the settings a file holds, and the warning that names one, worded the same in the log at start and in `config validate`. Pure.
 *
 * @packageDocumentation
 */

import { prepareConfigFile } from './schema.js';

/** A deprecated setting found in a config file. */
export interface DeprecatedSetting {
  /** Its dotted path, such as `mcp.scopes`. */
  key: string;
  /** Why it is ignored. */
  reason: string;
}

/**
 * A config file's object made ready to validate, and the deprecated
 * settings it held.
 *
 * @param raw - The parsed config file.
 * @returns Both.
 */
export function readConfigSettings(raw: Record<string, unknown>): {
  prepared: Record<string, unknown>;
  deprecated: DeprecatedSetting[];
} {
  const deprecated: DeprecatedSetting[] = [];
  const prepared = prepareConfigFile(raw, (key, reason) => {
    deprecated.push({ key, reason });
  });
  return { prepared, deprecated };
}

/**
 * The warning that names a deprecated setting.
 *
 * @param setting - The setting.
 * @param file - The config file holding it.
 * @returns One line.
 */
export const deprecatedSettingWarning = (
  { key, reason }: DeprecatedSetting,
  file: string,
): string =>
  `Deprecated config property "${key}" ignored. ${reason} ` +
  `Remove "${key}" from ${file} to silence this warning.`;
