/**
 * The server's writes to its config file, all under the file's lock ({@link withConfigLock}, which `POST /config/apply` takes too): one helper that reads the file, applies a change, checks the result as startup would, writes it atomically and reloads the running config at once. Every failure throws (a route answers 500, or 409 while another write holds the lock), so a revocation or rotation is never reported done when it wasn't, and an apply can't overwrite it (next-api.md, Event log).
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import { withFileLock } from '@karmaniverous/jeeves';

import { Conflict } from '../api/errors.js';
import { getConfig, resetConfig } from '../config/index.js';
import { jeevesConfigFileSchema } from '../config/schema.js';
import { writeFileAtomic } from './atomicWrite.js';

/**
 * Run `fn` holding the lock of the config file the service loaded, so no
 * other write to it (the server's own, or a config apply) runs meanwhile.
 *
 * @param fn - The work.
 * @returns Its result.
 * @throws `SERVER_CONFLICT` (409) when another write holds the lock (the
 *   lock fails fast); whatever `fn` throws.
 */
export async function withConfigLock<T>(fn: () => T | Promise<T>): Promise<T> {
  const { configPath } = getConfig();
  const results: T[] = [];
  try {
    await withFileLock(configPath, async () => {
      results.push(await fn());
    });
  } catch (err) {
    if ((err as { code?: unknown } | null)?.code === 'ELOCKED')
      throw new Conflict(
        'The server config file is being changed by another write; try again',
      );
    throw err;
  }
  return results[0];
}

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
 * @throws `SERVER_CONFLICT` while another write holds the lock; and when
 *   the file can't be read or parsed, the change throws, the result is
 *   invalid, or the write or reload fails. The file is then unchanged,
 *   except when only the reload failed.
 */
export async function updateConfigFile(change: ConfigChange): Promise<void> {
  const { configPath } = getConfig();
  await withConfigLock(() => {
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

/** A config file's insider entries, by email as written. */
export type InsiderEntries = Record<string, Record<string, unknown>>;

/**
 * The insider entries of a parsed config file, made (empty) when absent.
 *
 * @param raw - The parsed file; changed in place when it has none.
 * @returns The entries object inside `raw`.
 */
export function insiderEntriesOf(raw: Record<string, unknown>): InsiderEntries {
  raw.insiders ??= {};
  return raw.insiders as InsiderEntries;
}

/**
 * The key of an insider's entry, matched case-insensitively.
 *
 * @param insiders - The entries.
 * @param email - The insider.
 * @returns The key as written in the file.
 * @throws When the file has no such insider.
 */
export function insiderEntryKey(
  insiders: InsiderEntries,
  email: string,
): string {
  const normalizedEmail = email.toLowerCase();
  const matchingKey = Object.keys(insiders).find(
    (k) => k.toLowerCase() === normalizedEmail,
  );
  if (!matchingKey)
    throw new Error('Config file has no entry for that insider');
  return matchingKey;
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
  return updateConfigFile((raw) => {
    const insiders = insiderEntriesOf(raw);
    const matchingKey = insiderEntryKey(insiders, email);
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
