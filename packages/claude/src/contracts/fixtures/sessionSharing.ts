/**
 * Fixtures for the file the instances' plugins share about a session.
 *
 * @packageDocumentation
 */

import type { SessionSharing } from '../index.js';

const file = {
  /** The current version. */
  v: 1,
  /** Two instances' plugins are installed. */
  instances: {
    /** The person chose this one. */
    'jeeves-example-com': {
      /** Its display name. */
      name: 'Jeeves (jeeves.example.com)',
      /** This machine has no setting of its own for it. */
      always: false,
      /** What `server_sharing` last said. */
      answer: {
        /** Kept there. */
        sharing: 'on',
        /** Chosen for this session. */
        level: 'session',
        /** They chose it themselves, so there is nothing to tell. */
        tell: false,
      },
    },
    /** This one hasn't answered. */
    'jeeves-other-org': {
      /** Its display name. */
      name: 'Jeeves (other.org)',
      /** This machine has no setting of its own for it. */
      always: false,
    },
  },
  /** The one that gets the transcript. */
  chosen: 'jeeves-example-com',
  /** The first turn has ended. */
  turned: true,
  /** What Claude was last told, as the hooks compare it. */
  told: '{"kind":"saved"}',
  /** A card put the question. */
  asked: true,
  /** It was answered, so it never came up again. */
  askedAgain: false,
  /** Claude had made no check in the first turn, and was told once more. */
  checkedAgain: true,
  /** Claude was held back once, for the check. */
  held: [
    {
      /** The instance that hadn't answered. */
      step: 'check',
      /** The turn's prompt, and whether a hook had held it already. */
      stop: '11111111-2222-4333-8444-555555555555 false',
    },
  ],
  /** No session was started without the parent line. */
  parentLine: false,
  /** When a plugin last changed the file. */
  updatedAt: '2026-12-27T10:00:00.000Z',
} satisfies SessionSharing;

/** Files the plugins share about a session. */
export const sessionSharing = {
  /** Files the schema accepts. */
  valid: {
    /** The person chose one of two. */
    file,
    /** The start of a session: nobody has answered yet. */
    open: {
      ...file,
      /** One instance's plugin is installed. */
      instances: {
        /** It hasn't answered. */
        'jeeves-example-com': {
          /** Its display name. */
          name: 'Jeeves (jeeves.example.com)',
          /** This machine has no setting of its own for it. */
          always: false,
        },
      },
      /** So nothing is sent anywhere. */
      chosen: null,
      /** The first turn is still going on. */
      turned: false,
      /** Claude was told nothing yet. */
      told: '',
      /** Nor has it asked. */
      asked: false,
      /** It wasn't held back. */
      held: [],
    },
    /** Written by a later plugin, which keeps more in it. */
    unknownField: {
      ...file,
      /** A key this version doesn't know. */
      extra: true,
    },
  },
  /** Files the schema refuses, each for one reason. */
  invalid: {
    /** A later version, which this schema can't read. */
    unknownVersion: {
      ...file,
      /** The next version. */
      v: 2,
    },
    /** One instance at most gets a transcript. */
    twoChosen: {
      ...file,
      /** Never a list. */
      chosen: ['jeeves-example-com', 'jeeves-other-org'],
    },
  },
};
