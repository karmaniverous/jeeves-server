/**
 * The transcript entries of the server catalog (server spec 3.23, Designs 16 and 19): a person's setting for keeping Claude transcripts, asked and set through the MCP endpoint (`sharing`) and changed on the Connect page (`transcriptSetting`), the trade of its ticket for the pass the Claude plugin's hooks send with (`transcriptPass`), and what Claude sends itself, where a project's main chat shuts the hooks off and where they fail (`transcript`). Pure.
 *
 * @packageDocumentation
 */

import { access, BEARER_ONLY, PUBLIC, route, SESSION_ONLY } from './route.js';
import {
  sharingBodySchema,
  sharingResponseSchema,
  sharingSettingsSchema,
  transcriptBodySchema,
  transcriptPassBodySchema,
  transcriptPassResponseSchema,
  transcriptResponseSchema,
  transcriptSettingBodySchema,
} from './transcriptSchemas.js';

/** The transcript entries. */
export const TRANSCRIPT_ENTRIES = [
  {
    ...route('sharing', 'POST', '/api/transcript-sharing'),
    /** Which session, project and parent it is about, and what to set. */
    body: sharingBodySchema,
    /** Where the session stands, and the ticket when it is on. */
    response: sharingResponseSchema,
    // It changes only the caller's own settings: every permission level may
    // call it (`permissionOf`).
    ...access(BEARER_ONLY, 'write'),
  },
  {
    ...route('transcriptSetting', 'PUT', '/api/transcript-setting'),
    /** What to set, or whose setting to clear. */
    body: transcriptSettingBodySchema,
    /** The caller's settings after the change. */
    response: sharingSettingsSchema,
    ...access(SESSION_ONLY, 'write'),
  },
  {
    ...route('transcriptPass', 'POST', '/api/transcript-pass'),
    /** The ticket is the credential: nothing else says who sends. */
    body: transcriptPassBodySchema,
    /** The pass, for that session's transcript alone. */
    response: transcriptPassResponseSchema,
    ...access(PUBLIC, 'write'),
  },
  {
    ...route('transcript', 'POST', '/api/transcript'),
    /** What was said, as the plugin wrote it into a file. */
    body: transcriptBodySchema,
    /** Whether it was stored. */
    response: transcriptResponseSchema,
    // Only the caller's own transcript, and only what they said yes to: every
    // permission level may call it (`permissionOf`), as a pass is given to all.
    ...access(BEARER_ONLY, 'write'),
  },
] as const;
