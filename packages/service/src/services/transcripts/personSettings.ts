/**
 * A person's own settings for keeping their Claude transcripts here, as the Connect page shows and changes them (server spec 3.23, Design 5): their setting, and their projects and sessions that have one. Reads and writes the sharing file.
 *
 * @packageDocumentation
 */

import type {
  SharingSettings,
  TranscriptSettingBody,
} from '@karmaniverous/jeeves-server-core';

import { mayKeepTranscripts } from './allowed.js';
import { askOrSet } from './sharing.js';
import {
  changeSharingFile,
  type SharingFile,
  sharingFile,
} from './sharingFile.js';
import { settingFor } from './sharingRules.js';

/** The config these read. */
type Config = Parameters<typeof askOrSet>[0];

/**
 * A person's settings.
 *
 * @param config - Runtime config.
 * @param insider - The person.
 * @param now - The time (ms).
 * @returns Them; sessions with the last active first.
 * @throws When the sharing file can't be read.
 */
export function settingsOf(
  config: Config,
  insider: string,
  now: number,
): SharingSettings {
  const file = sharingFile(config, now);
  const own = settingFor(file, insider, {}).sharing;
  return {
    sharing: !mayKeepTranscripts(config, insider)
      ? 'denied'
      : own === 'on' || own === 'off'
        ? own
        : 'ask',
    projects: file.projects
      .filter((p) => p.insider === insider)
      .map(({ project, sharing }) => ({ id: project, sharing })),
    sessions: file.sessions
      .flatMap(({ session, sharing, day, ...entry }) =>
        entry.insider === insider && sharing !== undefined
          ? [{ id: session, sharing, lastActive: day }]
          : [],
      )
      .sort((a, b) => b.lastActive.localeCompare(a.lastActive)),
  };
}

/**
 * Take a session's own setting away. Which session started it stays; one that
 * has a setting has no question open.
 */
function clearSession(draft: SharingFile, insider: string, id: string): void {
  draft.sessions = draft.sessions.flatMap((entry) => {
    if (entry.insider !== insider || entry.session !== id) return [entry];
    const { sharing: _, ...rest } = entry;
    return rest.parent === undefined ? [] : [rest];
  });
}

/**
 * Change a person's settings.
 *
 * @param config - Runtime config.
 * @param insider - The person.
 * @param body - What to set or clear.
 * @param now - The time (ms).
 * @returns Their settings after it.
 * @throws When the sharing file can't be read or written.
 */
export function changeSettings(
  config: Config,
  insider: string,
  { set }: TranscriptSettingBody,
  now: number,
): SharingSettings {
  if (set.level === 'person') askOrSet(config, insider, { set }, now);
  else
    changeSharingFile(config, now, (draft) => {
      if (set.level === 'session') clearSession(draft, insider, set.id);
      else
        draft.projects = draft.projects.filter(
          (p) => p.insider !== insider || p.project !== set.id,
        );
    });
  return settingsOf(config, insider, now);
}
