/**
 * A config file as written: deprecated properties stripped and `${VAR}`
 * references substituted before validation, the same for startup,
 * `config validate` and `POST /config/apply` (#294).
 *
 * @packageDocumentation
 */

import { substituteEnvVars } from '@karmaniverous/jeeves';
import { z } from 'zod';

import {
  DEPRECATED_CONFIG_PROPS,
  DEPRECATED_CONFIG_REASONS,
} from './configDeprecated.js';
import { jeevesConfigSchema } from './schema.js';

/** A deprecated property found in a config file (its dotted path), with its reason. */
export type DeprecatedConfigHandler = (key: string, reason: string) => void;

/** Whether a value is a JSON object (not an array). */
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * A config object without its deprecated properties, in the order the file
 * has them. Goes into a block only when a deprecated property lies in it.
 *
 * @param block - The object.
 * @param prefix - The dotted path before its keys (`''` or `mcp.`).
 * @param onDeprecated - Called once per deprecated property.
 * @returns A copy without them.
 */
function withoutDeprecated(
  block: Record<string, unknown>,
  prefix: string,
  onDeprecated?: DeprecatedConfigHandler,
): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(block)) {
    const name = prefix + key;
    const inside = `${name}.`;
    const deprecated = DEPRECATED_CONFIG_PROPS.find((prop) => prop === name);
    if (deprecated) onDeprecated?.(name, DEPRECATED_CONFIG_REASONS[deprecated]);
    else if (
      isObject(value) &&
      DEPRECATED_CONFIG_PROPS.some((prop) => prop.startsWith(inside))
    )
      cleaned[key] = withoutDeprecated(value, inside, onDeprecated);
    else cleaned[key] = value;
  }
  return cleaned;
}

/**
 * The object to validate for a raw config file: deprecated properties
 * removed (each reported to `onDeprecated`), then `${VAR}` references
 * substituted from the environment. The raw object is not changed.
 *
 * @param raw - The parsed config file.
 * @param onDeprecated - Called once per deprecated property.
 * @returns The object to validate.
 */
export function prepareConfigFile(
  raw: Record<string, unknown>,
  onDeprecated?: DeprecatedConfigHandler,
): Record<string, unknown> {
  return substituteEnvVars(withoutDeprecated(raw, '', onDeprecated));
}

/**
 * {@link jeevesConfigSchema} for a config file as written: validates the
 * object {@link prepareConfigFile} makes of it. The service descriptor's
 * `configSchema`, so `config validate` and `POST /config/apply` accept
 * exactly what startup accepts; the apply route still writes the raw
 * object, `${VAR}` references intact.
 */
export const jeevesConfigFileSchema = z.preprocess(
  (raw) => (isObject(raw) ? prepareConfigFile(raw) : raw),
  jeevesConfigSchema,
);
