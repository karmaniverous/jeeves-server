/**
 * The hidden temporary sibling every server write is built in before it is renamed into place (Decisions 67, 94, 107): `.<name>.jeeves-tmp-<id>` beside the target, a name every watcher config ignores. Each temporary name in use is claimed in this process, so the orphan sweep (`tempSweep.ts`) never removes one a running write or copy still owns, whatever its modification time says. A case-only rename parks the entry itself under a sibling name of its own ({@link parkingSiblingOf}), which the sweep never matches: what sits there is the user's data, not a leftover. Pure apart from the in-process set.
 *
 * @packageDocumentation
 */

import crypto from 'node:crypto';
import path from 'node:path';

/** What follows the target's name in a temporary sibling's, before its id. */
const MARK = '.jeeves-tmp-';

/** What a parked entry's id starts with; no hex digit, so the sweep's pattern fails. */
const PARKED = 'keep-';

/** A sweepable temporary sibling's name: `.<name>.jeeves-tmp-<hex id>`. */
const TEMP_NAME = /^\..+\.jeeves-tmp-[0-9a-f]+$/;

/**
 * The names of the temporary siblings this process is using now. By name,
 * not path: the id is random, and a claim made under one spelling of a
 * folder (through a link, a mapped drive) must hold when the sweep reads
 * the folder under another.
 */
const claimed = new Set<string>();

/** A random id, unique among the temporary siblings of one folder. */
const newId = (): string => crypto.randomBytes(6).toString('hex');

/** `.<name><mark><id>` beside `target`. */
const siblingOf = (target: string, id: string): string =>
  path.join(path.dirname(target), `.${path.basename(target)}${MARK}${id}`);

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
  const temp = siblingOf(target, newId());
  const name = path.basename(temp);
  claimed.add(name);
  return { path: temp, release: () => claimed.delete(name) };
}

/**
 * A sibling name to park an existing entry under for a moment (a case-only
 * rename's middle step): `.<name>.jeeves-tmp-keep-<id>`, which watchers
 * ignore like any temporary sibling and the orphan sweep never removes,
 * even when the rename back failed or the server died with the entry
 * there.
 *
 * @param target - The path the entry ends at.
 * @returns The parking path beside it.
 */
export const parkingSiblingOf = (target: string): string =>
  siblingOf(target, PARKED + newId());

/**
 * Whether a file name is a temporary sibling's that the sweep may remove.
 *
 * @param name - A file or folder name (no folder part).
 * @returns True for `.<name>.jeeves-tmp-<hex id>`; false for a parked entry.
 */
export const isTempSiblingName = (name: string): boolean =>
  TEMP_NAME.test(name);

/**
 * Whether a running write or copy of this process owns a temporary path.
 *
 * @param temp - The temporary path, under any spelling of its folder.
 * @returns True while it is claimed.
 */
export const isClaimedTemp = (temp: string): boolean =>
  claimed.has(path.basename(temp));
