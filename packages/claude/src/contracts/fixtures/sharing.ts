/**
 * Fixtures for `server_sharing`: what Claude asks or sets, and the answers the hooks read.
 *
 * @packageDocumentation
 */

import type { SharingAnswer, SharingInput } from '../index.js';
import {
  PARENT_SESSION_ID,
  PROJECT,
  PUBLIC_HOST,
  PUBLIC_URL,
  SESSION_ID,
} from './values.js';

const check = {
  /** The session that asks. */
  session: SESSION_ID,
} satisfies SharingInput;

/** `server_sharing` inputs. */
export const sharingInput = {
  /** Inputs the schema accepts. */
  valid: {
    /** How does this session stand? */
    check,
    /** The same, for a project thread that another session started. */
    checkInProject: {
      ...check,
      /** The claude.ai project. */
      project: PROJECT,
      /** The session named in its first message. */
      parent: PARENT_SESSION_ID,
    } satisfies SharingInput,
    /** From a run that nobody watches. */
    checkUnattended: {
      ...check,
      /** Nobody could be told. */
      unattended: true,
    } satisfies SharingInput,
    /** The person chose to save this session. */
    sessionOn: {
      ...check,
      /** This session, and those it starts. */
      set: {
        /** Only this session. */
        level: 'session',
        /** Kept. */
        sharing: 'on',
      },
      /** They said so on the card. */
      userConfirmed: true,
    } satisfies SharingInput,
    /** Not this project. */
    projectOff: {
      ...check,
      /** Which project. */
      project: PROJECT,
      /** Turning off needs no confirmation. */
      set: {
        /** The project's main chat and threads. */
        level: 'project',
        /** Not kept. */
        sharing: 'off',
      },
    } satisfies SharingInput,
    /** From an app that has no session of its own. */
    personAsk: {
      /** The person's own setting. */
      set: {
        /** Every session with no nearer setting. */
        level: 'person',
        /** Ask in each new one. */
        sharing: 'ask',
      },
    } satisfies SharingInput,
    /** A project's setting needs no session. */
    projectWithoutSession: {
      /** Which project. */
      project: PROJECT,
      /** From any app of the person's. */
      set: {
        /** The project. */
        level: 'project',
        /** Not kept. */
        sharing: 'off',
      },
    } satisfies SharingInput,
    /** The hooks can't reach the instance from here. */
    blocked: {
      ...check,
      /** The network refused the host. */
      blocked: true,
    } satisfies SharingInput,
  },
  /** Inputs the schema refuses, each for one reason. */
  invalid: {
    /** A check is about a session. */
    withoutSession: {},
    /** Naming a project isn't enough either. */
    projectAlone: {
      /** Which project. */
      project: PROJECT,
    },
    /** Too long to go in a header with a pass. */
    longProject: {
      ...check,
      /** One character over. */
      project: 'p'.repeat(1001),
    },
    /** Which session? */
    sessionSetWithoutSession: {
      /** Valid by itself. */
      set: {
        /** Needs `session`. */
        level: 'session',
        /** Not kept. */
        sharing: 'off',
      },
    },
    /** Which project? */
    projectSetWithoutProject: {
      ...check,
      /** Valid by itself. */
      set: {
        /** Needs `project`. */
        level: 'project',
        /** Not kept. */
        sharing: 'off',
      },
    },
    /** Only a person's own setting can be "ask". */
    sessionSetToAsk: {
      ...check,
      /** A person's value on a session. */
      set: {
        /** The wrong level for it. */
        level: 'session',
        /** Not a session's setting. */
        sharing: 'ask',
      },
    },
    /** There are three levels. */
    unknownLevel: {
      ...check,
      /** A setting for nobody. */
      set: {
        /** Not a level. */
        level: 'everyone',
        /** A valid value. */
        sharing: 'off',
      },
    },
    /** A misspelt field is refused, never dropped. */
    unknownField: {
      ...check,
      /** Meant as `userConfirmed`. */
      confirmed: true,
    },
  },
};

const on = {
  /** The instance's name for people. */
  instance: `Jeeves (${PUBLIC_HOST})`,
  /** By which a plugin knows its own instance. */
  publicUrl: PUBLIC_URL,
  /** Kept. */
  sharing: 'on',
  /** The person's own setting decided. */
  level: 'person',
  /** They know. */
  tell: false,
  /** To trade for a pass; its form is the server's own. */
  ticket: 'ticket.example',
} satisfies SharingAnswer;

const { ticket: _ticket, ...untraded } = on;

/** `server_sharing` answers. */
export const sharingAnswer = {
  /** Answers the schema accepts. */
  valid: {
    /** The session is kept. */
    on,
    /** The person's own setting was turned on, with no session named. */
    onWithoutSession: untraded satisfies SharingAnswer,
    /** The session isn't kept. */
    off: {
      ...untraded,
      /** Not kept. */
      sharing: 'off',
      /** The parent session's setting decided. */
      level: 'parent',
      /** They haven't been told. */
      tell: true,
    } satisfies SharingAnswer,
    /** The person has to choose. */
    ask: {
      ...untraded,
      /** Nothing is set. */
      sharing: 'ask',
      /** So nothing decided. */
      level: null,
    } satisfies SharingAnswer,
    /** The session that started this one has no answer yet. */
    wait: {
      ...untraded,
      /** Follow it when it has. */
      sharing: 'wait',
      /** Nothing decided yet. */
      level: null,
    } satisfies SharingAnswer,
    /** The operator doesn't let the person send. */
    denied: {
      ...untraded,
      /** By the rules on `/event`. */
      sharing: 'denied',
      /** No setting of theirs. */
      level: null,
      /** They should know why. */
      tell: true,
    } satisfies SharingAnswer,
    /** A newer server says more than this schema knows. */
    newerServer: {
      ...on,
      /** A field of a later version. */
      later: true,
    },
  },
  /** Answers the schema refuses, each for one reason. */
  invalid: {
    /** A session that is off gets nothing to trade. */
    ticketWhileOff: {
      ...on,
      /** Off, with a ticket. */
      sharing: 'off',
    },
    /** On is always somebody's setting. */
    onWithoutLevel: {
      ...on,
      /** Whose? */
      level: null,
    },
    /** Nothing is set, so nothing decided. */
    askWithLevel: {
      ...untraded,
      /** To be chosen. */
      sharing: 'ask',
    },
    /** Claude must know whether to tell the person. */
    withoutTell: {
      ...on,
      /** Taken out. */
      tell: undefined,
    },
    /** No such state. */
    unknownState: {
      ...untraded,
      /** Not a state. */
      sharing: 'maybe',
    },
    /** An instance's address is HTTPS. */
    httpUrl: {
      ...on,
      /** The valid host over plain HTTP. */
      publicUrl: 'http://jeeves.johngalt.id',
    },
  },
};
