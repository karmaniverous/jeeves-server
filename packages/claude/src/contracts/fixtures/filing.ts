/**
 * Fixtures for records and what the drain receives and files: `server_record`'s input, event and answer, the stdin events with the server's stamp, and filed envelopes.
 *
 * @packageDocumentation
 */

import type {
  FiledEnvelope,
  RecordAnswer,
  RecordEvent,
  RecordInput,
  StdinEvent,
} from '../index.js';
import { transcriptChunk } from './session.js';
import {
  INSIDER,
  LOG_LINE,
  PARTICIPANT,
  PLUGIN_CLIENT,
  RECEIVED_AT,
  RECORD_ID,
  SESSION_ID,
  SKILLS_CLIENT,
} from './values.js';

const input = {
  /** The id a retry would send again. */
  recordId: RECORD_ID,
  /** Filed from a Claude Code session, so the session's id. */
  thread: SESSION_ID,
  /** A one-line summary. */
  title: 'jeeves-server 3.20.0 review settled',
  /** One decision. */
  decided: ['Insider-route retries wait in a retry file'],
  /** One option turned down. */
  rejected: ['Inline retries in the batch'],
  /** One fact verified. */
  checked: ['The queue advances its cursor per batch'],
  /** Markdown with a heading and a blank line, so line breaks are covered. */
  body: '## Why\n\nThe batch would stall for 12 minutes.',
  /** A project named by the caller. */
  project: 'jeeves-server',
  /** A working folder, which only a session has. */
  cwd: '/home/user/jeeves-server',
  /** Only the skills plugin files records. */
  client: SKILLS_CLIENT,
} satisfies RecordInput;

/** `server_record` inputs. */
export const recordInput = {
  /** Inputs the schema accepts. */
  valid: {
    /** Every field set. */
    input,
    /** Only the required fields, as from a chat with no project or folder. */
    minimal: {
      /** Required even here: it is what makes a retry safe. */
      recordId: RECORD_ID,
      /** An id minted for a chat, not a UUID. */
      thread: 'chat-5d3f',
      /** A title is always needed. */
      title: 'A settled question',
      /** Empty, not left out. */
      decided: [],
      /** Empty, not left out. */
      rejected: [],
      /** Empty, not left out. */
      checked: [],
      /** Required, as in every record. */
      client: SKILLS_CLIENT,
    } satisfies RecordInput,
  },
  /** Inputs the schema refuses, each for one reason. */
  invalid: {
    /** The id must be a UUID. */
    notUuid: {
      ...input,
      /** A readable id, which could clash with another. */
      recordId: 'record-1',
    },
    /** The title is over its limit. */
    longTitle: {
      ...input,
      /** One character over the 200 allowed. */
      title: 'x'.repeat(201),
    },
    /** The body is over its limit. */
    largeBody: {
      ...input,
      /** One byte over the 64 KiB allowed. */
      body: 'x'.repeat(64 * 1024 + 1),
    },
    /** An instance's plugin can't file records. */
    wrongClient: {
      ...input,
      /** A valid client claim, but of the wrong plugin. */
      client: PLUGIN_CLIENT,
    },
  },
};

const recordEvent = {
  /** What a drain route matches on. */
  type: 'jeeves.claude.record',
  /** The current version. */
  v: 1,
  ...input,
  /** Added by the server, never sent by the caller. */
  receivedAt: RECEIVED_AT,
} satisfies RecordEvent;

/** Record events, as `server_record` enqueues them. */
export const recordEventFile = {
  /** Events the schema accepts. */
  valid: {
    /** The full input with the server's fields. */
    recordEvent,
  },
  /** Events the schema refuses, each for one reason. */
  invalid: {
    /** A later version, which this schema can't read. */
    unknownVersion: {
      ...recordEvent,
      /** The next version. */
      v: 2,
    },
    /** The time lacks its milliseconds. */
    secondsOnly: {
      ...recordEvent,
      /** Valid ISO 8601, but less precise than the contract. */
      receivedAt: '2026-12-14T05:30:00Z',
    },
  },
};

/** What every answer to `server_record` says, filed or not. */
const receipt = {
  /** The id the caller sent. */
  recordId: RECORD_ID,
  /** When the server first saw that id. */
  receivedAt: RECEIVED_AT,
};

/** `server_record`'s answers. */
export const recordAnswer = {
  /** Answers the schema accepts. */
  valid: {
    /** A route took the record. */
    filed: {
      /** The record route. */
      matched: 'claude-record',
      ...receipt,
    } satisfies RecordAnswer,
    /** The instance has no record route, so nothing was filed. */
    unmatched: {
      /** No route took it. */
      matched: null,
      ...receipt,
    } satisfies RecordAnswer,
  },
  /** Answers the schema refuses. */
  invalid: {
    /** A record can only be taken by the record route. */
    otherRoute: {
      /** A real answer from `/event`, but for a webhook. */
      matched: 'jira',
      ...receipt,
    },
  },
};

const { main, cloud, part } = transcriptChunk.valid;

const transcript = {
  ...main,
  /** Who sent it, as the server worked out from the key. */
  identity: {
    /** The key's owner. */
    insider: INSIDER,
    /** Hooks send with an MCP key. */
    via: 'mcpKey',
    /** Copied from the chunk's own `client`. */
    client: PLUGIN_CLIENT,
  },
  /** Stamped by the server. */
  receivedAt: RECEIVED_AT,
} satisfies StdinEvent;

/** Events as a drain command reads them on stdin. */
export const stdinEvent = {
  /** Events the schema accepts. */
  valid: {
    /** A chunk of a session's own log, sent from the user's machine. */
    transcript,
    /** A cloud session's chunk, sent with a shared key for another insider. */
    cloudWithParticipant: {
      ...cloud,
      /** The key's owner and the session's user, who differ here. */
      identity: {
        /** The owner of the shared key. */
        insider: INSIDER,
        /** Cloud sessions send with an MCP key too. */
        via: 'mcpKey',
        /** Copied from the chunk's own `client`. */
        client: PLUGIN_CLIENT,
        /**
         * The session's user, set because the chunk's email is an insider's.
         */
        participant: PARTICIPANT,
      },
      /** Stamped by the server. */
      receivedAt: RECEIVED_AT,
    } satisfies StdinEvent,
    /** One fragment of a log line too long for one chunk. */
    part: { ...transcript, ...part } satisfies StdinEvent,
    /** A record filed through a connected app. */
    recordByGrant: {
      ...recordEvent,
      /** Who filed it. */
      identity: {
        /** The insider who connected the app. */
        insider: INSIDER,
        /** The app's access token. */
        via: 'grant',
        /** Copied from the record's own `client`. */
        client: SKILLS_CLIENT,
      },
    } satisfies StdinEvent,
    /** A record filed with an MCP key. */
    recordByMcpKey: {
      ...recordEvent,
      /** Who filed it. */
      identity: {
        /** The key's owner. */
        insider: INSIDER,
        /** The MCP endpoint takes a key as well as an app's token. */
        via: 'mcpKey',
        /** Copied from the record's own `client`. */
        client: SKILLS_CLIENT,
      },
    } satisfies StdinEvent,
    /** The server copies any two strings, empty ones included. */
    emptyClientVersion: {
      ...transcript,
      /** The same sender, naming itself loosely. */
      identity: {
        ...transcript.identity,
        /** Too loose for a sender's own schema, but not for a reader's. */
        client: {
          /** Not a plugin's name. */
          name: 'x',
          /** Empty. */
          version: '',
        },
      },
    } satisfies StdinEvent,
    /** Something other than the plugins sent it. */
    foreignClient: {
      ...transcript,
      /** The same insider, through another tool. */
      identity: {
        ...transcript.identity,
        /** A tool of the insider's own. */
        client: {
          /** Not a plugin's name. */
          name: 'my-tool',
          /** Not in the plugins' version format. */
          version: '1',
        },
      },
    } satisfies StdinEvent,
  },
  /** Events the schema refuses, each for one reason. */
  invalid: {
    /** A drain must know who sent an event. */
    withoutIdentity: {
      ...main,
      /** Present, so only the identity is missing. */
      receivedAt: RECEIVED_AT,
    },
    /** A drain must know when the server took an event. */
    withoutReceivedAt: {
      ...main,
      /** Present, so only the time is missing. */
      identity: transcript.identity,
    },
    /** Only an MCP key or a grant can send these events. */
    unknownVia: {
      ...transcript,
      /** A real insider with a credential no event has. */
      identity: {
        /** Valid, so only `via` is wrong. */
        insider: INSIDER,
        /** A URL key, which the insider routes never accept. */
        via: 'url',
      },
    },
    /** No contract describes this event. */
    unknownType: {
      ...transcript,
      /** In the plugins' namespace, but unknown. */
      type: 'jeeves.claude.other',
    },
    /** A later version, which this schema can't read. */
    unknownVersion: {
      ...transcript,
      /** The next version. */
      v: 2,
    },
    /** A part is one fragment of one line. */
    partWithTwoLines: {
      ...transcript,
      ...part,
      /** One too many. */
      lines: ['a', 'b'],
    },
    /** The server never copies such a client, so a drain never sees one. */
    clientWithExtraKey: {
      ...transcript,
      /** The same sender, with a client the server would drop. */
      identity: {
        ...transcript.identity,
        /** A valid claim with one key added. */
        client: {
          ...PLUGIN_CLIENT,
          /** A key the claim doesn't have. */
          build: '1',
        },
      },
    },
  },
};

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
