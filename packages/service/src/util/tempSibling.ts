/**
 * The hidden temporary sibling every server write is built in before it is renamed into place (Decisions 67, 94, 107): `.<name>.jeeves-tmp-<id>` beside the target, a name every watcher config ignores. Each temporary path in use is claimed in this process, so the orphan sweep (`tempSweep.ts`) never removes one a running write or copy still owns, whatever its modification time says. Pure apart from that in-process set.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';
import path from 'node:path';

import { pathKey } from './pathKey.js';

/** What follows the target's name in a temporary sibling's, before its id. */
const MARK = '.jeeves-tmp-';

/** A temporary sibling's name: `.<name>.jeeves-tmp-<hex id>`. */
const TEMP_NAME = /^\..+\.jeeves-tmp-[0-9a-f]+$/;

/** The keys of the temporary paths this process is using now. */
const claimed = new Set<string>();

/** A temporary sibling in use. */
export interface TempSibling {
  /** Its path, beside the target. */
  path: string;
  /** Give it up: call once the write has renamed or removed it. */
  release: () => void;
}

/**
 * Claim a new temporary sibling for a write to `target`.
 *
 * @param target - The path the write ends at.
 * @returns `.<name>.jeeves-tmp-<id>` beside it, claimed until released.
 */
export function claimTempSibling(target: string): TempSibling {
  const id = crypto.randomBytes(6).toString('hex');
  const temp = path.join(
    path.dirname(target),
    `.${path.basename(target)}${MARK}${id}`,
  );
  const key = pathKey(temp);
  claimed.add(key);
  return { path: temp, release: () => claimed.delete(key) };
}

/**
 * Whether a file name is a temporary sibling's.
 *
 * @param name - A file or folder name (no folder part).
 * @returns True for `.<name>.jeeves-tmp-<id>`.
 */
export const isTempSiblingName = (name: string): boolean =>
  TEMP_NAME.test(name);

/**
 * Whether a running write or copy of this process owns a temporary path.
 *
 * @param temp - The temporary path.
 * @returns True while it is claimed.
 */
export const isClaimedTemp = (temp: string): boolean =>
  claimed.has(pathKey(temp));
