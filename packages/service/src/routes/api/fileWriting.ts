/**
 * The one way the file routes write an existing file (`fileWrite`, `fileEdit`, a replacing upload): under the lock of its real path, and when that is the server's own config file (a link to it counts), under the config's lock too, so an edit over the version its caller read can't undo a key rotation written meanwhile (409 while another write holds it); the config is then loaded at once, and one that can't be loaded stays written and is reported, in the reply and the log (3.22 Design 8, Decision 223). Writes the file system; may reload the running config.
 *
 * @packageDocumentation
 */

import type { ConfigNotLoaded } from '@karmaniverous/jeeves-server-core';

import { realPathOfNearest } from '../../auth/resolvedScope.js';
import { getConfig } from '../../config/index.js';
import {
  type ConfigLogger,
  loadConfigChange,
} from '../../config/loadConfigChange.js';
import { invalidateListing } from '../../services/listingDetails.js';
import { withConfigLock } from '../../util/configPersist.js';
import { pathKey } from '../../util/pathKey.js';
import { withRealFileLock } from '../../util/realFileLock.js';
import { replaceFile } from '../../util/replaceFile.js';

/** Replaces the locked file's content, at most once. */
export type Replace = (bytes: Buffer) => Promise<void>;

/** What a write did. */
export interface FileWritten<T> {
  /** What the work returned. */
  result: T;
  /** For the reply: `config` when the file is the config and didn't load. */
  configReport: {
    /** Left out for any other file, and for a config that loaded. */
    config?: ConfigNotLoaded;
  };
}

/**
 * Whether a real path is the running config's file.
 *
 * @param real - The path, with its links resolved.
 * @returns Whether it is.
 */
export const isConfigFile = (real: string): boolean =>
  pathKey(real) === pathKey(realPathOfNearest(getConfig().configPath));

/** Load the config just written; what the reply says when it can't be. */
function loadWritten(logger: ConfigLogger): ConfigNotLoaded | undefined {
  const failure = loadConfigChange(logger);
  return failure && { loaded: false, error: failure.message };
}

/**
 * Check and replace an existing file.
 *
 * @param resolved - The file, as the request resolved it.
 * @param logger - The request's log, told how the config loaded.
 * @param work - Given the real path to read and what replaces its content;
 *   it makes its checks (the caller's version among them) under the locks.
 *   Not calling `replace` leaves the file as it is.
 * @returns The work's result, and what the reply says about the config.
 * @throws `SERVER_CONFLICT` (409) while another write holds the config's
 *   lock; whatever `work` throws.
 */
export async function writeExistingFile<T>(
  resolved: string,
  logger: ConfigLogger,
  work: (real: string, replace: Replace) => Promise<T>,
): Promise<FileWritten<T>> {
  const done: {
    replaced: boolean;
    configReport: { config?: ConfigNotLoaded };
  } = { replaced: false, configReport: {} };
  const result = await withRealFileLock(resolved, async (real) => {
    const isConfig = isConfigFile(real);
    const run = (): Promise<T> =>
      work(real, async (bytes) => {
        await replaceFile(real, bytes);
        done.replaced = true;
        invalidateListing(real);
        const config = isConfig ? loadWritten(logger) : undefined;
        if (config) done.configReport = { config };
      });
    return isConfig ? withConfigLock(run) : run();
  });
  if (done.replaced) invalidateListing(resolved);
  return { result, configReport: done.configReport };
}
