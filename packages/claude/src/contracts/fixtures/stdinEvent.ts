/**
 * Fixtures for the events a drain command reads on stdin, with the server's stamp.
 *
 * @packageDocumentation
 */

import type { StdinEvent } from '../index.js';
import { recordEvent } from './record.js';
import { transcriptChunk } from './session.js';
import {
  INSIDER,
  PARTICIPANT,
  PLUGIN_CLIENT,
  RECEIVED_AT,
  SKILLS_CLIENT,
} from './values.js';

const { main, cloud, part, withPass } = transcriptChunk.valid;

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
    /** A chunk sent with a pass that came from a connected app. */
    transcriptByPass: {
      ...withPass,
      /** The person signed in to the app. */
      identity: {
        /** The insider the pass names. */
        insider: INSIDER,
        /** What the pass came from. */
        via: 'grant',
        /** Copied from the chunk's own `client`. */
        client: PLUGIN_CLIENT,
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
