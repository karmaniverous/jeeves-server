/**
 * The startup sweep of the server's own folders (Decisions 112, 114): the folders of the config file, the event log and the queue cursor, the OAuth credential folder and the diagram registry, where a crash may have left a temporary file of the write path or of an earlier version's writers. Reads config; writes the file system; never throws.
 *
 * @packageDocumentation
 */

import path from 'node:path';

import { diagramCacheDir } from '../config/cachePaths.js';
import type { RuntimeConfig } from '../config/types.js';
import { type ServerFiles, sweepServerFolders } from '../util/tempSweep.js';

/**
 * The server's own files and folders the write path writes.
 *
 * @param config - Runtime config.
 * @returns Them.
 */
export function serverFilesOf(config: RuntimeConfig): ServerFiles {
  return {
    files: [
      config.configPath,
      config.eventLogPath,
      config.eventQueueCursorPath,
    ],
    jsonFolders: [
      ...(config.oauth ? [config.oauth.credentialDir] : []),
      path.join(diagramCacheDir(config.diagramCachePath), 'sources'),
    ],
  };
}

/**
 * Sweep the server's own folders once, as it starts.
 *
 * @param config - Runtime config.
 * @returns The paths removed.
 */
export const sweepAtStartup = (config: RuntimeConfig): Promise<string[]> =>
  sweepServerFolders(serverFilesOf(config));
