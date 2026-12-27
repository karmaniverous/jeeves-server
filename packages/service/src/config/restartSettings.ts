/**
 * The settings the server reads only at start, so a change to one waits for a restart, though the rest of the config is reloaded at once (issue #402). One list for the reply of `POST /config/apply`, the log and the test that the setup guide names each. Pure.
 *
 * @packageDocumentation
 */

import { isDeepStrictEqual } from 'node:util';

import { authorizationServerOf } from '../services/authorizationServer/settings.js';
import { diagramCacheDir, exportCacheDir } from './cachePaths.js';
import type { RuntimeConfig } from './types.js';

/**
 * Each setting's dotted path in the config file, with the value start
 * reads, defaults filled in: writing out a default changes nothing.
 * `undefined` means the setting isn't used, which takes effect at once (its
 * feature is off), so only a value waits for a restart.
 */
const RESTART_SETTINGS: Readonly<
  Record<string, (config: RuntimeConfig) => unknown>
> = {
  port: (c) => c.port,
  'logging.level': (c) => c.logging?.level ?? 'info',
  'logging.file': (c) => c.logging?.file ?? null,
  // Without a file there is nothing to rotate.
  'logging.rotation': (c) => (c.logging?.file ? c.logging.rotation : undefined),
  diagramCachePath: (c) => diagramCacheDir(c.diagramCachePath),
  exportCachePath: (c) => exportCacheDir(c.exportCachePath),
  // The Claude plugin's builds stay beside the queue of the start.
  eventQueue: (c) => c.eventQueuePath,
  'diagrams.render.maxConcurrent': (c) => c.diagrams.render.maxConcurrent,
  'mcp.maxTextBytes': (c) => c.mcp.maxTextBytes,
  'mcp.maxImageBytes': (c) => c.mcp.maxImageBytes,
  'mcp.allowedOrigins': (c) => c.mcp.allowedOrigins,
  // The size of a request `/mcp` takes is set from it.
  'files.createBase64MaxBytes': (c) => c.files.createBase64MaxBytes,
  'auth.email.smtpUrl': (c) => c.emailAuth?.smtpUrl,
  // Turning it on, or moving `grantDir`, loads the grants; the rest of the
  // block, and turning it off, take effect at once.
  authorizationServer: (c) => authorizationServerOf(c)?.grantDir,
  'claude.jeevesDir': (c) => c.claude?.jeevesDir ?? null,
  'claude.pluginDir': (c) => c.claude?.pluginDir ?? null,
  'claude.toolsDir': (c) => c.claude?.toolsDir ?? null,
};

/** The dotted paths of the settings read only at start. */
export const RESTART_SETTING_KEYS: readonly string[] =
  Object.keys(RESTART_SETTINGS);

/**
 * The settings read only at start whose value differs from the one the
 * process started with.
 *
 * @param started - The config at start.
 * @param running - The config now.
 * @returns Their dotted paths.
 */
export const restartSettingsOf = (
  started: RuntimeConfig,
  running: RuntimeConfig,
): string[] =>
  Object.entries(RESTART_SETTINGS)
    .filter(([, read]) => {
      const now = read(running);
      return now !== undefined && !isDeepStrictEqual(now, read(started));
    })
    .map(([key]) => key);
