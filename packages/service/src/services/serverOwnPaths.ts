/**
 * The server's own files on disk: its config file with the lock that guards its writes, its two cache folders, the transcript sharing file, the folder of `jeeves-admin` and jeeves-tools and the authorization server's grant folder. File and folder operations refuse to create, copy, move, rename or delete them for every caller (`services/pathGuards.ts`): a safeguard, not an access rule, since who may read or edit them is decided by scopes alone (Decision 214). Reads the file system (real paths).
 *
 * @packageDocumentation
 */

import path from 'node:path';

import { realPathOfNearest } from '../auth/resolvedScope.js';
import { diagramCacheDir, exportCacheDir } from '../config/cachePaths.js';
import type { RuntimeConfig } from '../config/types.js';
import { claudeAdminDirOf } from './claude/buildKinds.js';
import { sharingPathOf } from './transcripts/sharingFile.js';

/** One of the server's own files or folders. */
export interface ServerOwnPath {
  /** Absolute file system path. */
  fsPath: string;
  /** Whether everything below it is the server's own too. */
  folder: boolean;
}

/**
 * A path as given (resolved) and as its real path when a link leads to it.
 *
 * @param own - The path.
 * @returns One or two paths of the same kind.
 */
const withRealPath = ({ fsPath, folder }: ServerOwnPath): ServerOwnPath[] => {
  const given = path.resolve(fsPath);
  return [...new Set([given, realPathOfNearest(given)])].map((p) => ({
    fsPath: p,
    folder,
  }));
};

/**
 * The server's own files: the config file it was loaded from; jeeves' lock
 * folder `<config>.lock` and its `<config>.lock.takeover` guard (whoever
 * made either would block key rotation and revocation); the two cache
 * folders; the transcript sharing file (deleting it would forget who turned
 * sharing off); the folder `jeeves-admin` and jeeves-tools are kept in (spec 3.22
 * Design 3); and, when configured, the authorization server's `grantDir`
 * (Decision 131; enabled or not). Each as given and as its real path.
 *
 * @param config - Runtime config.
 * @returns The paths.
 */
export function serverOwnPaths(config: RuntimeConfig): ServerOwnPath[] {
  const lock = `${config.configPath}.lock`;
  const grantDir = config.authorizationServer?.grantDir;
  const folders = [
    lock,
    `${lock}.takeover`,
    exportCacheDir(config.exportCachePath),
    diagramCacheDir(config.diagramCachePath),
    claudeAdminDirOf(config.eventQueuePath),
    ...(grantDir === undefined ? [] : [grantDir]),
  ];
  return [
    { fsPath: config.configPath, folder: false },
    { fsPath: sharingPathOf(config.eventQueuePath), folder: false },
    ...folders.map((fsPath) => ({ fsPath, folder: true })),
  ].flatMap(withRealPath);
}
