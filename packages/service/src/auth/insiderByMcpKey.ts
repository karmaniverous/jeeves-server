/**
 * The configured insider whose MCP key a credential is (Decisions 48, 174): the one lookup behind an MCP-key bearer and `X-Jeeves-Event-Key`, so a change to how MCP keys are checked reaches both. Compared in constant time. Pure, over the configured insiders.
 *
 * @packageDocumentation
 */

import { computeMcpKey } from '@karmaniverous/jeeves-server-core';

import type { ResolvedInsider, RuntimeConfig } from '../config/types.js';
import { timingSafeEqual } from '../util/crypto.js';

/**
 * The insider whose MCP key `key` is.
 *
 * @param config - Runtime config.
 * @param key - The credential.
 * @returns The insider, or undefined when it is no insider's MCP key.
 */
export const insiderByMcpKey = (
  config: RuntimeConfig,
  key: string,
): ResolvedInsider | undefined =>
  config.resolvedInsiders.find(
    (ri) =>
      ri.mcpSeed !== undefined &&
      timingSafeEqual(key, computeMcpKey(ri.mcpSeed)),
  );
