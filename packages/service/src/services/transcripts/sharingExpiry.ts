/**
 * What the sharing file no longer needs (server spec 3.23, Design 5): a person who left the config; a session that is on, 90 days after it was last active; a session with only a parent or an open question, after 30. A session that is off stays for good, and one that its parent made off stays as an off session of its own, so resuming an old session can't start sharing again. Pure.
 *
 * @packageDocumentation
 */

import type { SharingFile } from './sharingFile.js';
import { lineage } from './sharingRules.js';

/** Days without activity after which a session that is on is dropped. */
export const ON_DAYS = 90;

/** The same for one with only a parent or an open question. */
export const CHILD_DAYS = 30;

const DAY_MS = 86_400_000;

/**
 * The file without what has run out.
 *
 * @param file - The settings.
 * @param people - The insiders in the config.
 * @param today - The UTC day.
 * @returns A new file.
 */
export function pruned(
  file: SharingFile,
  people: ReadonlySet<string>,
  today: string,
): SharingFile {
  const idleDays = (day: string) =>
    (Date.parse(today) - Date.parse(day)) / DAY_MS;
  return {
    ...file,
    people: file.people.filter((p) => people.has(p.insider)),
    sessions: file.sessions.flatMap((entry) => {
      const { insider, session, sharing, day } = entry;
      const limit = sharing === 'on' ? ON_DAYS : CHILD_DAYS;
      if (sharing === 'off' || idleDays(day) < limit) return [entry];
      const above = lineage(file, insider, session)
        .slice(1)
        .find((e) => e.sharing !== undefined);
      return above?.sharing === 'off'
        ? [{ insider, session, sharing: 'off' as const, day }]
        : [];
    }),
  };
}
