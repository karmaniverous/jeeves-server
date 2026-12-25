/**
 * Who may have jeeves-tools and `jeeves-admin` (spec 3.22 Design 3; Decisions 224 and 225): any caller whose own scopes allow the path `/jeeves-tools`, whatever kind of caller it is, but the server's own `_internal` key. The check is always on that path, whichever file is asked for; no folder is behind it. A root of that name would make access to its files the same scope, so nothing is offered beside one. Pure.
 *
 * @packageDocumentation
 */

import { INTERNAL_KEY_NAME } from '../config/types.js';
import { encodeUrlPath, type RootEntry } from '../util/platform.js';
import type { Identity } from './credentials.js';
import { canAccessPath } from './scopeAccess.js';

/** The name no root may have beside an offer. */
const TOOLS_NAME = 'jeeves-tools';

/** The path whose scope decides, and the route prefix of both files. */
export const TOOLS_PATH = `/${TOOLS_NAME}`;

/**
 * Whether an identity may have both files.
 *
 * @param identity - The identity.
 * @returns Whether its scopes allow `/jeeves-tools` (`_internal` is no
 *   caller).
 */
export const canAccessTools = (
  identity: Pick<Identity, 'kind' | 'name' | 'scopes'>,
): boolean =>
  !(identity.kind === 'machineKey' && identity.name === INTERNAL_KEY_NAME) &&
  canAccessPath(TOOLS_PATH, identity.scopes);

/**
 * Whether a root has the package's name, in any case.
 *
 * @param roots - The roots.
 * @returns Whether one has.
 */
export const hasToolsRoot = (roots: readonly RootEntry[]): boolean =>
  roots.some((root) => root.id.toLowerCase() === TOOLS_NAME);

/** `/jeeves-tools/<file>`. */
const TOOLS_FILE = new RegExp(`^${TOOLS_PATH}/([^/]+)$`);

/**
 * The file a browse path given to `downloadLink` names, when it is one of
 * these and not a file of a root.
 *
 * @param contentPath - The decoded browse path (leading `/`).
 * @param rootsOf - The roots, read only for such a path.
 * @returns The file's name, or undefined for any other path.
 */
export function toolsFileOf(
  contentPath: string,
  rootsOf: () => readonly RootEntry[],
): string | undefined {
  const file = TOOLS_FILE.exec(contentPath)?.[1];
  return file === undefined || hasToolsRoot(rootsOf()) ? undefined : file;
}

/**
 * A file's address, below the instance's public URL.
 *
 * @param file - Its name.
 * @returns `/jeeves-tools/<file>`, encoded.
 */
export const toolsUrlPath = (file: string): string =>
  encodeUrlPath(`${TOOLS_PATH}/${file}`);
