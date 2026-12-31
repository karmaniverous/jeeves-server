/**
 * What replies say about the caller's own access (server spec 3.24, Designs 1 and 2): the `level` field of `drives`, `browse` and `fileContent`, sent only to an insider or key whose scopes have an entry with a level, and the answers to `authStatus`'s `check`. For showing only: every action is checked again when it comes. Reads the file system for paths in scope.
 *
 * @packageDocumentation
 */

import type { Permission } from '@karmaniverous/jeeves-server-core';
import type { FastifyRequest } from 'fastify';

import { contentAccess, levelOf, levelOn } from '../../auth/accessLevel.js';
import type { Identity } from '../../auth/credentials.js';
import { hasLevels } from '../../auth/scopeLevels.js';
import type { RootEntry } from '../../util/platform.js';
import { requireNoTraversal } from './contentRoute.js';

/** Gives the `level` field of a file or folder, or no field. */
export type LevelField = (urlPath: string) => { level?: Permission | null };

/**
 * The `level` field for a request's caller. It is worked out only for a
 * caller whose replies have it.
 *
 * @param request - The request.
 * @param roots - The roots.
 * @returns The function; its path is a browse path, leading slash optional.
 */
export function levelFieldOf(
  request: FastifyRequest,
  roots: RootEntry[],
): LevelField {
  const identity = request.access?.identity;
  if (!identity || !hasLevels(identity.scopes)) return () => ({});
  return (urlPath) => ({
    level: levelOf(
      contentAccess(identity, `/${urlPath.replace(/^\/+/, '')}`, () => roots),
    ),
  });
}

/**
 * The answers to `check`.
 *
 * @param identity - Who asks, about themselves.
 * @param check - The paths, or the one path.
 * @param roots - The roots.
 * @returns One answer for each path, which it repeats as asked.
 * @throws `SERVER_INVALID_PATH` (400) for a path with `..`.
 */
export const accessAnswers = (
  identity: Identity,
  check: readonly string[],
  roots: RootEntry[],
): { path: string; level: Permission | null }[] =>
  check.map((path) => {
    requireNoTraversal(path);
    const urlPath = path.startsWith('/') ? path : `/${path}`;
    return { path, level: levelOn(identity, urlPath, () => roots) };
  });
