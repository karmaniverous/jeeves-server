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

/** A deprecated property found in a config file, with its reason. */
export type DeprecatedConfigHandler = (key: string, reason: string) => void;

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
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    const deprecated = DEPRECATED_CONFIG_PROPS.find((prop) => prop === key);
    if (deprecated) onDeprecated?.(key, DEPRECATED_CONFIG_REASONS[deprecated]);
    else cleaned[key] = value;
  }
  return substituteEnvVars(cleaned);
}

/**
 * {@link jeevesConfigSchema} for a config file as written: validates the
 * object {@link prepareConfigFile} makes of it. The service descriptor's
 * `configSchema`, so `config validate` and `POST /config/apply` accept
 * exactly what startup accepts; the apply route still writes the raw
 * object, `${VAR}` references intact.
 */
export const jeevesConfigFileSchema = z.preprocess(
  (raw) =>
    raw !== null && typeof raw === 'object' && !Array.isArray(raw)
      ? prepareConfigFile(raw as Record<string, unknown>)
      : raw,
  jeevesConfigSchema,
);
