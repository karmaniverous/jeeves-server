/**
 * Whether this instance's authorization server is on (Decision 135), and its settings when it is: the `authorizationServer` block of the running config with `enabled` true and a `grantDir` (which config validation requires then). Pure.
 *
 * @packageDocumentation
 */

import type { RuntimeConfig } from '../../config/types.js';

/** The settings of an authorization server that is on. */
export type AuthorizationServerSettings = NonNullable<
  RuntimeConfig['authorizationServer']
> & { enabled: true; grantDir: string };

/**
 * The authorization server's settings, when it is on.
 *
 * @param config - Runtime config.
 * @returns The settings, or undefined when the block is absent, disabled,
 *   or (never after validation) without a `grantDir`.
 */
export function authorizationServerOf(
  config: RuntimeConfig,
): AuthorizationServerSettings | undefined {
  const settings = config.authorizationServer;
  if (!settings?.enabled || settings.grantDir === undefined) return undefined;
  return { ...settings, enabled: true, grantDir: settings.grantDir };
}
