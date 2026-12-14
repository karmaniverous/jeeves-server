/**
 * Starts the Claude plugin service with the server (spec 3.20 Design 5, Decision 176): reads the package and the general skills once, serves the cache's last good build, generates for the config, and again on each config reload. Reads the file system and imports the plugin package.
 *
 * @packageDocumentation
 */

import { onConfigReload } from '../../config/index.js';
import type { RuntimeConfig } from '../../config/types.js';
import {
  type ClaudeLogger,
  type ClaudePlugin,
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
  // Registered first: a reload during start is caught up below.
  const held: { latest: RuntimeConfig; plugin?: ClaudePlugin } = {
    latest: config,
  };
  onConfigReload((reloaded) => {
    held.latest = reloaded;
    void held.plugin?.regenerate(reloaded);
  });
  const plugin = await startClaudePlugin({
    config,
    prepared: await prepare(config),
    logger,
  });
  held.plugin = plugin;
  setClaudePlugin(plugin);
  if (held.latest !== config) await plugin.regenerate(held.latest);
}
