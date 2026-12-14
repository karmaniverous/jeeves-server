/**
 * The instance plugin's name from its public host (Claude plugin spec Decisions 38, 59): `jeeves-` and the normalised host, without repeating a leading `jeeves`. Pure.
 *
 * @packageDocumentation
 */

import { instancePluginNameSchema } from '../contracts/common.js';
import { GenerateError } from './errors.js';

/**
 * The instance plugin's name, which is also its `.mcp.json` server key:
 * `jeeves.johngalt.id` gives `jeeves-johngalt-id`, `dev.jeeves.johngalt.id`
 * gives `jeeves-dev-jeeves-johngalt-id`.
 *
 * @param host - The public host.
 * @returns The plugin name.
 * @throws GenerateError (`NO_PUBLIC_URL`) when the host gives no name, or one
 *   that isn't an instance plugin name (`jeeves-skills`).
 */
export const pluginNameFromHost = (host: string): string => {
  const normalised = host
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^jeeves(?:-|$)/, '');
  const name = `jeeves-${normalised}`;
  const parsed = instancePluginNameSchema.safeParse(name);
  if (!parsed.success)
    throw new GenerateError(
      'NO_PUBLIC_URL',
      `The public host ${host} gives no usable plugin name (${name}).`,
    );
  return parsed.data;
};
