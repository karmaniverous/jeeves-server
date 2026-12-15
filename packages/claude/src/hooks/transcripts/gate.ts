/**
 * The transcript gate (Claude plugin spec §4.13): a session's logs may be sent when `share_transcripts` is on and its working directory equals, is inside, or matches a `transcript_projects` entry (a folder, or a glob with `*` and `**`), compared with forward slashes and, on Windows, without regard to case. Pure.
 *
 * @packageDocumentation
 */

import type { HookSettings } from '../settings.js';

/**
 * A path with forward slashes and no trailing slash (a root keeps its own).
 *
 * @param path - The path.
 * @returns The path, normalised.
 */
const forward = (path: string): string => {
  const slashed = path.trim().replace(/\\/g, '/');
  return slashed.length > 1 && slashed.endsWith('/') && !/^\w:\/$/.test(slashed)
    ? slashed.replace(/\/+$/, '')
    : slashed;
};

/**
 * An entry as a regular expression: `**` any run of characters, `*` any
 * run within one folder name, everything else literal, matching the folder
 * itself or anything inside it.
 *
 * @param entry - The entry, normalised.
 * @param win32 - Compare without regard to case.
 * @returns The expression.
 */
const entryPattern = (entry: string, win32: boolean): RegExp => {
  const body = entry
    .split(/(\*\*|\*)/)
    .map((piece) =>
      piece === '**'
        ? '.*'
        : piece === '*'
          ? '[^/]*'
          : piece.replace(/[.+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('');
  const inside = entry.endsWith('/') ? '.*' : '(?:/.*)?';
  return new RegExp(`^${body}${inside}$`, win32 ? 'i' : '');
};

/**
 * Whether a working directory is one of the listed projects.
 *
 * @param cwd - The session's working directory.
 * @param entries - `transcript_projects`.
 * @param platform - The platform the session runs on.
 * @returns Whether any entry matches.
 */
export const isListedProject = (
  cwd: string,
  entries: readonly string[],
  platform: NodeJS.Platform = process.platform,
): boolean => {
  const win32 = platform === 'win32';
  const dir = forward(cwd);
  return entries.some((entry) => entryPattern(forward(entry), win32).test(dir));
};

/**
 * Decides the gate for a session.
 *
 * @param settings - The hook's settings.
 * @param cwd - The session's working directory.
 * @param platform - The platform the session runs on.
 * @returns Whether its logs may be sent.
 */
export const decideShare = (
  settings: Pick<HookSettings, 'shareTranscripts' | 'transcriptProjects'>,
  cwd: string,
  platform?: NodeJS.Platform,
): boolean =>
  settings.shareTranscripts &&
  isListedProject(cwd, settings.transcriptProjects, platform);
