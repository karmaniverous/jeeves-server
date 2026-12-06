/**
 * The hidden temporary sibling every server write is built in before it is renamed into place (Decisions 67, 94, 107): `.<name>.jeeves-tmp-<id>` beside the target, a name every watcher config ignores. Each temporary name in use is claimed in this process, so the orphan sweep (`tempSweep.ts`) never removes one a running write or copy still owns, whatever its modification time says. A case-only rename parks the entry itself under a sibling name of its own ({@link parkingSiblingOf}), which the sweep never matches: what sits there is the user's data, not a leftover. No request reaches such an entry and no listing shows one ({@link hasTempSiblingName}, Decision 118; `services/tempReach.ts`). Pure apart from the in-process set.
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

/** {@link TEMP_NAME} in any case, as a case-insensitive file system reads a name. */
const TEMP_NAME_ANY_CASE = new RegExp(TEMP_NAME.source, 'i');

/** What Windows drops from the end of a name: dots, spaces and a stream suffix. */
const IGNORED_TAIL = /(?::.*|[. ]+)$/;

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
 * Whether a segment of a path names a temporary sibling, under any spelling
 * a file system could read as one (Decision 118): any case, and with the
 * trailing dots, spaces or stream suffix Windows ignores. Wider than
 * {@link isTempSiblingName} on purpose: the sweep removes only the exact
 * name, while no request may reach the entry under any spelling. A parked
 * entry (`keep-`) never matches.
 *
 * @param spelled - A name or a path, with either separator.
 * @returns True when one of its segments is a temporary sibling's name.
 */
export const hasTempSiblingName = (spelled: string): boolean =>
  spelled
    .split(/[\\/]/)
    .some((segment) =>
      TEMP_NAME_ANY_CASE.test(segment.replace(IGNORED_TAIL, '')),
    );

/**
 * Whether a running write or copy of this process owns a temporary path.
 *
 * @param temp - The temporary path, under any spelling of its folder.
 * @returns True while it is claimed.
 */
export const isClaimedTemp = (temp: string): boolean =>
  claimed.has(path.basename(temp));
