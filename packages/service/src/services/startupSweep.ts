/**
 * The startup sweep of the server's own folders (Decisions 112, 114): the folders of the config file, the event log, the queue cursor and the transcript sharing file, the grant folder (3.19), the OAuth credential folder and the diagram registry, where a crash may have left a temporary file of the write path or of an earlier version's writers. Reads config; writes the file system; never throws.
 *
 * @packageDocumentation
 */

import path from 'node:path';

import { diagramCacheDir } from '../config/cachePaths.js';
import type { RuntimeConfig } from '../config/types.js';
import { type ServerFiles, sweepServerFolders } from '../util/tempSweep.js';
import { sharingPathOf } from './transcripts/sharingFile.js';

/** What 3.17 named a credential file's temporary: `<provider>-<account>-oauth2.json.tmp`. */
const OLD_CREDENTIAL_TEMP = /^[^.].*-oauth2\.json\.tmp$/;

/** What 3.17 named a diagram registry entry's temporary: `<hash>.json.<pid>.tmp`. */
const OLD_REGISTRY_TEMP = /^[^.]+\.json\.\d+\.tmp$/;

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
      sharingPathOf(config.eventQueuePath),
    ],
    folders: [
      ...(config.authorizationServer?.grantDir === undefined
        ? []
        : [{ folder: config.authorizationServer.grantDir }]),
      ...(config.oauth
        ? [{ folder: config.oauth.credentialDir, oldTemp: OLD_CREDENTIAL_TEMP }]
        : []),
      {
        folder: path.join(diagramCacheDir(config.diagramCachePath), 'sources'),
        oldTemp: OLD_REGISTRY_TEMP,
      },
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
