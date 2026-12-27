/**
 * Fixtures for the envelopes a drain files.
 *
 * @packageDocumentation
 */

import type { FiledEnvelope } from '../index.js';
import { input } from './record.js';
import {
  INSIDER,
  LOG_LINE,
  PARTICIPANT,
  PLUGIN_CLIENT,
  RECEIVED_AT,
  SESSION_ID,
  SKILLS_CLIENT,
} from './values.js';

const message = JSON.parse(LOG_LINE) as Record<string, unknown>;

/** The metadata every filed example shares. */
const filed = {
  /** The session the log or record belongs to. */
  thread: SESSION_ID,
  /** Null: the session's own log, or a record. */
  agentId: null,
  /** When the server took the event, not when it was filed. */
  receivedAt: RECEIVED_AT,
};

const byKey = {
  /** The current version. */
  v: 1,
  /** A session's log, sent from the user's machine. */
  metadata: {
    ...filed,
    /** The key's owner, since the chunk named no one else. */
    participant: INSIDER,
    /** Known from the key. */
    participantRule: 'key',
    /** The insider's own key. */
    credential: {
      /** The same person as `participant`. */
      insider: INSIDER,
      /** Hooks send with an MCP key. */
      via: 'mcpKey',
      /** Set on the user's machine. */
      keyVia: 'local',
    },
    /** The instance's plugin. */
    client: PLUGIN_CLIENT,
  },
  /** One line of the log, parsed. */
  message,
} satisfies FiledEnvelope;

/** Filed envelopes. */
export const filedEnvelope = {
  /** Envelopes the schema accepts. */
  valid: {
    /** The participant is the key's owner. */
    byKey,
    /** Something other than the plugins sent it. */
    foreignClient: {
      ...byKey,
      /** The same source, through another tool. */
      metadata: {
        ...byKey.metadata,
        /** Kept as the server copied it. */
        client: {
          /** Not a plugin's name. */
          name: 'my-tool',
          /** Not in the plugins' version format. */
          version: '1',
        },
      },
    } satisfies FiledEnvelope,
    /**
     * The participant is the cloud session's user, named by the chunk's email.
     */
    byEmail: {
      /** The current version. */
      v: 1,
      /** A cloud session's log. */
      metadata: {
        ...filed,
        /** The session's user, not the key's owner. */
        participant: PARTICIPANT,
        /** Known from the email the chunk carried. */
        participantRule: 'email',
        /** A key shared by the cloud environment. */
        credential: {
          /** The key's owner. */
          insider: INSIDER,
          /** Hooks send with an MCP key. */
          via: 'mcpKey',
          /** From the environment's network secret. */
          keyVia: 'networkSecret',
        },
        /** The instance's plugin. */
        client: PLUGIN_CLIENT,
      },
      /** One line of the log, parsed. */
      message,
    } satisfies FiledEnvelope,
    /** A transcript sent with a pass that came from a connected app. */
    byPass: {
      ...byKey,
      /** The same log, without a key. */
      metadata: {
        ...byKey.metadata,
        /** Known from the app the person connected. */
        participantRule: 'grant',
        /** The app's sign-in, and how the hook sent. */
        credential: {
          /** The insider who connected the app. */
          insider: INSIDER,
          /** What the pass came from. */
          via: 'grant',
          /** The hook had a pass, no key. */
          keyVia: 'pass',
        },
      },
    } satisfies FiledEnvelope,
    /** A record, not a log line. */
    record: {
      /** The current version. */
      v: 1,
      /** A record filed through a connected app. */
      metadata: {
        ...filed,
        /** The insider who filed it. */
        participant: INSIDER,
        /** Known from the credential the record was filed with. */
        participantRule: 'grant',
        /** A connected app; `keyVia` is absent, since no hook sent a key. */
        credential: {
          /** The insider who connected the app. */
          insider: INSIDER,
          /** The app's access token. */
          via: 'grant',
        },
        /** The skills plugin. */
        client: SKILLS_CLIENT,
      },
      /** The record as Claude wrote it, without the server's fields. */
      message: { ...input },
    } satisfies FiledEnvelope,
  },
  /** Envelopes the schema refuses, each for one reason. */
  invalid: {
    /** A later version, which this schema can't read. */
    unknownVersion: {
      ...byKey,
      /** The next version. */
      v: 2,
    },
    /** The participant was known in a way no rule names. */
    unknownRule: {
      /** Valid, so only the rule is wrong. */
      v: 1,
      /** Valid but for the rule. */
      metadata: {
        ...filed,
        /** A real insider. */
        participant: INSIDER,
        /** Taking the sender's word is not a rule. */
        participantRule: 'claimed',
        /** A valid credential, without the optional `keyVia`. */
        credential: {
          /** The key's owner. */
          insider: INSIDER,
          /** An MCP key. */
          via: 'mcpKey',
        },
      },
      /** One line of the log, parsed. */
      message,
    },
  },
};
