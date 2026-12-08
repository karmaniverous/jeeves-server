/**
 * The resource registry (spec 3.19 §8.2; Decisions 127, 141): each resource tokens are issued for, with its URL on the public origin and the permissions it offers; and which resource an RFC 8707 `resource` parameter names. While `/mcp` is the only resource, an omitted `resource` means it; an unknown one names none. Pure.
 *
 * @packageDocumentation
 */

import {
  type Permission,
  PERMISSIONS,
  type ResourceId,
  RESOURCES,
} from '@karmaniverous/jeeves-server-core';

import type { RuntimeConfig } from '../../config/types.js';
import { getPublicOrigin } from '../../util/publicOrigin.js';

/** A resource tokens are issued for. */
export interface Resource {
  /** Its id (`mcp`). */
  id: ResourceId;
  /** Its URL: the public origin and its path. */
  url: string;
  /** The permission levels it offers. */
  permissions: readonly Permission[];
}

/**
 * Every resource of the instance, on its public origin (`publicUrl`, which
 * an enabled authorization server requires).
 *
 * @param config - Runtime config.
 * @returns The resources, or none without a public origin.
 */
export function resourcesOf(config: RuntimeConfig): Resource[] {
  const origin = getPublicOrigin(
    { publicUrl: config.publicUrl, trustProxyHeaders: false },
    { headers: {} },
  );
  if (origin === null) return [];
  return (Object.keys(RESOURCES) as ResourceId[]).map((id) => ({
    id,
    url: `${origin}${RESOURCES[id]}`,
    permissions: PERMISSIONS,
  }));
}

/**
 * The resource a request names (RFC 8707): the one whose URL it is,
 * compared as parsed URLs; when it names none and there is only one
 * resource, that one (Decision 127).
 *
 * @param config - Runtime config.
 * @param requested - The `resource` parameter, if sent.
 * @returns The resource, or undefined for an unknown one.
 */
export function resourceNamed(
  config: RuntimeConfig,
  requested: string | undefined,
): Resource | undefined {
  const resources = resourcesOf(config);
  if (requested === undefined)
    return resources.length === 1 ? resources[0] : undefined;
  if (!URL.canParse(requested)) return undefined;
  const href = new URL(requested).href;
  return resources.find((r) => new URL(r.url).href === href);
}

/**
 * A resource by id, on the public origin.
 *
 * @param config - Runtime config.
 * @param id - Its id.
 * @returns It, or undefined without a public origin.
 */
export const resourceById = (
  config: RuntimeConfig,
  id: ResourceId,
): Resource | undefined =>
  new Map(resourcesOf(config).map((r) => [r.id, r])).get(id);

/**
 * Whether two resource ids are the same resource. While `/mcp` is the only
 * resource they always are; the checks that ask (a code's or a grant's
 * resource against the request's) stay for the resources to come.
 *
 * @param a - One id.
 * @param b - The other.
 * @returns Whether they are equal.
 */
export const sameResource = (a: ResourceId, b: ResourceId): boolean =>
  (a as string) === b;
