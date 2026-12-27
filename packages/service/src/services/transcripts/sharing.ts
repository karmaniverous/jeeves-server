/**
 * Asking for and changing whether a person's Claude transcripts are kept here (server spec 3.23, Designs 5 to 7, 14 and 16): the check and the setting behind `sharing`, whether Claude should tell the person, and the state a transcript is taken or refused by. Reads and writes the sharing file.
 *
 * @packageDocumentation
 */

import type {
  SharingBody,
  SharingResponse,
} from '@karmaniverous/jeeves-server-core';

import type { QueuedTranscript } from '../../config/types.js';
import { mayKeepTranscripts } from './allowed.js';
import {
  changeSharingFile,
  dayOf,
  type SharingFile,
  sharingFile,
} from './sharingFile.js';
import {
  sessionEntry,
  type Setting,
  settingFor,
  type SharingPlace,
} from './sharingRules.js';

/** The config these read. */
type Config = Parameters<typeof mayKeepTranscripts>[0] &
  Parameters<typeof sharingFile>[0];

/** How long until a person is told again that a network blocks the instance. */
const BLOCKED_AGAIN_MS = 7 * 86_400_000;

/** Nobody can choose: not offered to this person, or not filed here. */
const DENIED: Setting = { sharing: 'denied', level: null };

/** A person's entry in a draft, made when there is none. */
function personOf(
  draft: SharingFile,
  insider: string,
): SharingFile['people'][number] {
  const found = draft.people.find((p) => p.insider === insider);
  if (found) return found;
  const made = { insider };
  draft.people.push(made);
  return made;
}

/** A session's entry in a draft, active today, made when there is none. */
function sessionOf(
  draft: SharingFile,
  insider: string,
  session: string,
  day: string,
): SharingFile['sessions'][number] {
  const found = sessionEntry(draft, insider, session);
  if (found) return Object.assign(found, { day });
  const made = { insider, session, day };
  draft.sessions.push(made);
  return made;
}

/** Write what the person set. */
function applySet(
  draft: SharingFile,
  insider: string,
  { set, session, project }: SharingBody,
  day: string,
): void {
  if (set?.level === 'person') personOf(draft, insider).sharing = set.sharing;
  else if (set?.level === 'project' && project !== undefined) {
    draft.projects = draft.projects.filter(
      (p) => p.project !== project || p.insider !== insider,
    );
    draft.projects.push({ insider, project, sharing: set.sharing });
  } else if (set?.level === 'session' && session !== undefined)
    sessionOf(draft, insider, session, day).sharing = set.sharing;
}

/**
 * Note a session's parent and whether its question is open. The parent named
 * first stays. A session with neither, and no setting, has no entry.
 */
function noteSession(
  draft: SharingFile,
  insider: string,
  session: string,
  place: { parent?: string; day: string; settingNow: () => Setting },
): void {
  const entry = sessionOf(draft, insider, session, place.day);
  if (place.parent !== session) entry.parent ??= place.parent;
  if (place.settingNow().sharing === 'ask') entry.waiting = true;
  else delete entry.waiting;
  if (!entry.sharing && !entry.parent && !entry.waiting)
    draft.sessions = draft.sessions.filter((s) => s !== entry);
}

/**
 * Whether Claude should tell the person, who counts as told from here on: of a
 * blocked network once a week; else of their own setting, or that they may not
 * send, once until it changes other than by their own hand. Where nobody is
 * there, nobody is told, and a later session does it.
 */
function tellNow(
  draft: SharingFile,
  insider: string,
  { blocked, unattended, set }: SharingBody,
  { sharing, level }: Setting,
  now: number,
): boolean {
  const person = () => personOf(draft, insider);
  if (unattended) return false;
  if (blocked) {
    const last = person().toldBlockedAt;
    if (last !== undefined && now - Date.parse(last) < BLOCKED_AGAIN_MS)
      return false;
    person().toldBlockedAt = new Date(now).toISOString();
    return true;
  }
  if (sharing !== 'denied' && set) {
    if (set.level === 'person' && set.sharing !== 'ask')
      person().told = set.sharing;
    return false;
  }
  if (sharing !== 'denied' && level !== 'person') return false;
  const state = sharing === 'on' || sharing === 'off' ? sharing : 'denied';
  if (person().told === state) return false;
  person().told = state;
  return true;
}

/**
 * Answer `sharing`: note the session, set what is to be set, and say where it
 * stands. Someone who may not send can still turn sharing off, never on.
 *
 * @param config - Runtime config.
 * @param insider - Who asks.
 * @param body - What they ask or set.
 * @param now - The time (ms).
 * @returns The state, the level that decided, and whether to tell the person.
 * @throws When the sharing file can't be read or written.
 */
export function askOrSet(
  config: Config,
  insider: string,
  body: SharingBody,
  now: number,
): Setting & Pick<SharingResponse, 'tell'> {
  const allowed = mayKeepTranscripts(config, insider);
  const { session, project, parent, set } = body;
  const day = dayOf(now);
  return changeSharingFile(config, now, (draft) => {
    if (allowed || set?.sharing !== 'on') applySet(draft, insider, body, day);
    // Without a session the answer is about what was set, a person's setting
    // whatever project was named.
    const place: SharingPlace =
      session === undefined && set?.level === 'person'
        ? {}
        : { session, project };
    const settingNow = () =>
      allowed ? settingFor(draft, insider, place) : DENIED;
    if (session !== undefined)
      noteSession(draft, insider, session, { parent, day, settingNow });
    const setting = settingNow();
    return { ...setting, tell: tellNow(draft, insider, body, setting, now) };
  });
}

/**
 * Whether what waits in the queue may still be filed: false once sharing was
 * turned off for its session. Nothing else drops what was taken already.
 *
 * @param config - Runtime config.
 * @param transcript - Whose it is, and of which session.
 * @param now - The time (ms).
 * @returns Whether to file it.
 * @throws When the sharing file can't be read.
 */
export const mayStillFile = (
  config: Parameters<typeof sharingFile>[0],
  { insider, ...place }: QueuedTranscript,
  now: number,
): boolean =>
  settingFor(sharingFile(config, now), insider, place).sharing !== 'off';

/**
 * What a session is set to as one of its transcript chunks arrives, whether
 * or not its person may send. A session with an entry counts as active today.
 *
 * @param config - Runtime config.
 * @param insider - Who sends.
 * @param place - The session, and its project where the sender names one.
 * @param now - The time (ms).
 * @returns The state.
 * @throws When the sharing file can't be read.
 */
export function setTo(
  config: Parameters<typeof sharingFile>[0],
  insider: string,
  place: SharingPlace,
  now: number,
): SharingResponse['sharing'] {
  const day = dayOf(now);
  const entry = sessionEntry(sharingFile(config, now), insider, place.session);
  if (entry && entry.day !== day)
    try {
      changeSharingFile(config, now, (draft) => {
        sessionOf(draft, insider, entry.session, day);
      });
    } catch (error) {
      // The setting is known: at worst an `on` runs out too early.
      console.error('[transcripts] could not note a session as active:', error);
    }
  return settingFor(sharingFile(config, now), insider, place).sharing;
}

/**
 * Where a session stands as one of its transcript chunks arrives.
 *
 * @param config - Runtime config.
 * @param insider - Who sends.
 * @param place - The session, and its project where the sender names one.
 * @param now - The time (ms).
 * @returns The state.
 * @throws When the sharing file can't be read.
 */
export const sharingOf = (
  config: Config,
  insider: string,
  place: SharingPlace,
  now: number,
): SharingResponse['sharing'] =>
  mayKeepTranscripts(config, insider)
    ? setTo(config, insider, place, now)
    : DENIED.sharing;
