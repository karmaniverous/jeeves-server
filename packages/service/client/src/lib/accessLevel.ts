/**
 * What the site offers for a file, folder or listing row, from the `level` in the server's reply (server spec 3.24, Designs 1 and 2). For showing only: the server checks every call. Pure.
 *
 * @packageDocumentation
 */

import {
  type Permission,
  permissionIncludes,
} from '@karmaniverous/jeeves-server-core/catalog';

import type { FileContent } from './apiTypes';

/** A reply's `level`: left out unless the caller's scopes have levels. */
export type AccessLevel = Permission | null | undefined;

/**
 * Whether an insider's level allows what needs another one.
 *
 * @param level - The level: null for none, left out for everything.
 * @param needed - What the control's call needs.
 * @returns Whether to offer it.
 */
export const allowsLevel = (level: AccessLevel, needed: Permission): boolean =>
  level === undefined || (level !== null && permissionIncludes(level, needed));

/**
 * Whether to offer changing a file's text: Edit, the block controls, its
 * checkboxes, undo and redo.
 *
 * @param file - The file as the server answered it.
 * @returns True for an insider who may write it.
 */
export const mayWriteFile = (
  file: Pick<FileContent, 'isInsider' | 'level'>,
): boolean => file.isInsider && allowsLevel(file.level, 'write');
