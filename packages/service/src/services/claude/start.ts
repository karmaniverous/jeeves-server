/**
 * Starts the Claude plugin service and then the `jeeves-admin` one with the server (spec 3.20 Design 5, Decision 176; spec 3.22 Design 2): reads the package, the general skills and jeeves-tools once, serves each cache's last good build, generates for the config, and again on each config reload. Reads the file system and imports the plugin package.
 *
 * @packageDocumentation
 */

import { onConfigReload } from '../../config/index.js';
import type { RuntimeConfig } from '../../config/types.js';
import { setAdminPlugin, startAdminPlugin } from './adminPlugin.js';
import { setClaudePlugin, startClaudePlugin } from './claudePlugin.js';
import type { ClaudeLogger } from './generationError.js';
import { prepare } from './prepare.js';
import { prepareTools } from './prepareTools.js';

/**
 * Start generating and serving the plugins.
 *
 * @param config - The config at start.
 * @param logger - Where generation reports.
 * @returns Once the first generation of each has run.
 */
export async function startClaude(
  config: RuntimeConfig,
  logger: ClaudeLogger,
): Promise<void> {
  // Registered first: a reload during start is caught up below.
  let latest = config;
  const started: { regenerate(config: RuntimeConfig): Promise<void> }[] = [];
  onConfigReload((reloaded) => {
    latest = reloaded;
    for (const service of started) void service.regenerate(reloaded);
  });
  /** Hold a service for reloads, caught up on one that came before. */
  const hold = async (service: (typeof started)[number]) => {
    started.push(service);
    if (latest !== config) await service.regenerate(latest);
  };

  const prepared = await prepare(config);
  const plugin = await startClaudePlugin({ config, prepared, logger });
  setClaudePlugin(plugin);
  await hold(plugin);

  // After the instance's own plugins are served: a fault here can't stop them.
  const admin = await startAdminPlugin({
    config,
    prepared: await prepareTools(config, prepared),
    logger,
  });
  setAdminPlugin(admin);
  await hold(admin);
}
