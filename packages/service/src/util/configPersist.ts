/**
 * The server's own writes to its config file: one locked helper that reads the file, applies a change, checks the result as startup would, writes it atomically and reloads the running config at once. Every failure throws (a route answers 500), so a revocation or rotation is never reported done when it wasn't (next-api.md, Event log).
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import { withFileLock } from '@karmaniverous/jeeves';

import { getConfig, resetConfig } from '../config/index.js';
import { jeevesConfigFileSchema } from '../config/schema.js';
import { writeFileAtomic } from './atomicWrite.js';

/** A change to the parsed config file, made in place. */
export type ConfigChange = (raw: Record<string, unknown>) => void;

/** Read and parse the config file; throws when it can't. */
function readConfigFile(configPath: string): Record<string, unknown> {
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as unknown;
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
    throw new Error('Config file is not a JSON object');
  return raw as Record<string, unknown>;
}

/**
 * Change the config file the service loaded, under its file lock: read it,
 * apply `change`, validate the result as startup does (so a change can't
 * leave a file the server won't load), write it atomically and reload the
 * running config before the lock is released.
 *
 * @param change - The change, made in place on the parsed file.
 * @throws When the file can't be read or parsed, is locked by another
 *   write (`ELOCKED`), the change throws, the result is invalid, or the
 *   write or reload fails. The file is then unchanged, except when only
 *   the reload failed.
 */
export async function updateConfigFile(change: ConfigChange): Promise<void> {
  const { configPath } = getConfig();
  await withFileLock(configPath, () => {
    const raw = readConfigFile(configPath);
    change(raw);
    const checked = jeevesConfigFileSchema.safeParse(raw);
    if (!checked.success)
      throw new Error(
        `Config change refused, the result is invalid: ${checked.error.issues
          .map((i) => `${i.path.join('.')}: ${i.message}`)
          .join('; ')}`,
      );
    writeFileAtomic(configPath, JSON.stringify(raw, null, 2));
    resetConfig();
  });
}

/**
 * Set fields of one insider's entry (matched case-insensitively), keeping
 * everything else, through {@link updateConfigFile}.
 *
 * @param email - The insider.
 * @param fields - The fields to set.
 * @throws As {@link updateConfigFile}, and when the file has no such insider.
 */
export function updateInsiderEntry(
  email: string,
  fields: Record<string, unknown>,
): Promise<void> {
  const normalizedEmail = email.toLowerCase();
  return updateConfigFile((raw) => {
    const insiders = (raw.insiders ?? {}) as Record<
      string,
      Record<string, unknown>
    >;
    const matchingKey = Object.keys(insiders).find(
      (k) => k.toLowerCase() === normalizedEmail,
    );
    if (!matchingKey)
      throw new Error('Config file has no entry for that insider');
    // In place: `insiders` is the object inside `raw`.
    insiders[matchingKey] = { ...insiders[matchingKey], ...fields };
  });
}

/**
 * Persist an insider's login seed and its creation time, and reload.
 *
 * @param email - The insider.
 * @param seed - The new seed.
 * @param createdAt - When it was created (ISO).
 * @throws As {@link updateInsiderEntry}.
 */
export function writeInsiderSeedToConfig(
  email: string,
  seed: string,
  createdAt: string,
): Promise<void> {
  return updateInsiderEntry(email, { seed, keyCreatedAt: createdAt });
}
