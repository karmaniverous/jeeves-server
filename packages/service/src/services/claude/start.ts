/**
 * Starts the Claude plugin service with the server (spec 3.20 Design 5, Decision 176): reads the package and the general skills once, serves the cache's last good build, generates for the config, and again on each config reload. Reads the file system and imports the plugin package.
 *
 * @packageDocumentation
 */

import { onConfigReload } from '../../config/index.js';
import type { RuntimeConfig } from '../../config/types.js';
import {
  type ClaudeLogger,
  setClaudePlugin,
  startClaudePlugin,
} from './claudePlugin.js';
import { prepare } from './prepare.js';

/**
 * Start generating and serving the plugin.
 *
 * @param config - The config at start.
 * @param logger - Where generation reports.
 * @returns Once the first generation has run.
 */
export async function startClaude(
  config: RuntimeConfig,
  logger: ClaudeLogger,
): Promise<void> {
  const plugin = await startClaudePlugin({
    config,
    prepared: await prepare(config),
    logger,
  });
  setClaudePlugin(plugin);
  onConfigReload((reloaded) => {
    void plugin.regenerate(reloaded);
  });
}
