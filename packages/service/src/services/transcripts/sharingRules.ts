/**
 * Which setting decides for a session (server spec 3.23, Designs 5, 6 and 14): its own, the nearest one of the sessions that started it, the project's, the person's. Without any, the person is asked, or the session waits for the answer the one that started it still owes. Pure.
 *
 * @packageDocumentation
 */

import type { SharingResponse } from '@karmaniverous/jeeves-server-core';

import type { SharingFile } from './sharingFile.js';

/** A session's entry. */
type SessionEntry = SharingFile['sessions'][number];

/** What a setting is looked up for. */
export interface SharingPlace {
  /** The session's id, if one is meant. */
  session?: string;
  /** The project's id or name, if known. */
  project?: string;
}

/** Where a session stands, by the settings alone. */
export type Setting = Pick<SharingResponse, 'level' | 'sharing'>;

/** One of an insider's sessions, if it has an entry. */
export const sessionEntry = (
  file: SharingFile,
  insider: string,
  session: string | undefined,
): SessionEntry | undefined =>
  file.sessions.find((s) => s.session === session && s.insider === insider);

/**
 * The entries of a session and of those that started it, nearest first, up to
 * one without an entry. A session of someone else's never counts, and a ring
 * ends where it closes.
 *
 * @param file - The settings.
 * @param insider - Whose session it is.
 * @param session - The session's id.
 * @returns The entries.
 */
export function lineage(
  file: SharingFile,
  insider: string,
  session: string | undefined,
): SessionEntry[] {
  const found: SessionEntry[] = [];
  let entry = sessionEntry(file, insider, session);
  while (entry && !found.includes(entry)) {
    found.push(entry);
    entry =
      entry.parent === undefined
        ? undefined
        : sessionEntry(file, insider, entry.parent);
  }
  return found;
}

/**
 * Where a session, or a project or person without one, stands.
 *
 * @param file - The settings.
 * @param insider - The person.
 * @param place - The session and project.
 * @returns The state, and the level that decided.
 */
export function settingFor(
  file: SharingFile,
  insider: string,
  { session, project }: SharingPlace,
): Setting {
  const entries = lineage(file, insider, session);
  const nearest = entries.find((e) => e.sharing !== undefined);
  if (nearest?.sharing)
    return {
      sharing: nearest.sharing,
      level: nearest === entries[0] ? 'session' : 'parent',
    };
  const ofProject = file.projects.find(
    (p) => p.project === project && p.insider === insider,
  );
  if (ofProject) return { sharing: ofProject.sharing, level: 'project' };
  const own = file.people.find((p) => p.insider === insider)?.sharing;
  if (own === 'on' || own === 'off') return { sharing: own, level: 'person' };
  const waits = entries.slice(1).some((e) => e.waiting);
  return { sharing: waits ? 'wait' : 'ask', level: null };
}
