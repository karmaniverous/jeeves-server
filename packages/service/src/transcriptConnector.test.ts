import fs from 'node:fs';

import { transcriptBatch } from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { getConfig } from './config/index.js';
import { NO_ROUTE_ERROR } from './routes/api/transcripts.js';
import { TRANSCRIPT_ROUTE } from './services/transcripts/allowed.js';
import {
  forgetSharingFiles,
  sharingPathOf,
} from './services/transcripts/sharingFile.js';
import { patchConfig } from './testing/grantWire.js';
import { bearer } from './testing/mcpClient.js';
import {
  patchInsider,
  queued,
  sessionOff,
  sessionOn,
  stored,
  transcriptCalls,
  useTranscriptWire,
} from './testing/transcriptWire.js';

const wire = useTranscriptWire();
const { post, share } = transcriptCalls(wire);

const { main } = transcriptBatch.valid;

/** Send a batch, as Claude does. */
const send = (batch: object, headers: object = bearer(wire.token)) =>
  post('/api/transcript', batch, headers);

describe('server_transcript', () => {
  it.each([
    ['off', () => share(sessionOff)],
    [
      'ask',
      () => {
        fs.rmSync(sharingPathOf(getConfig().eventQueuePath));
        forgetSharingFiles();
      },
    ],
    [
      'denied',
      () => {
        patchInsider({ deny: ['/event'] });
      },
    ],
  ] as [string, () => unknown][])(
    'stores and logs nothing once sharing is %s, and Claude hears it',
    {
      meta: {
        harm: 'access',
        catches:
          'Text that Claude sends is kept after the person switched saving off.',
      },
    },
    async (sharing, change) => {
      await share(sessionOn);
      await change();
      const before = stored();
      const res = await send(main);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ stored: false, sharing });
      expect(stored()).toEqual(before);
    },
  );

  it.each([
    ['no session', { ...main, session: undefined }],
    ['no messages', { ...main, messages: [] }],
    ['a message without text', { ...main, messages: [{ from: 'user' }] }],
  ])(
    'refuses %s',
    {
      meta: {
        harm: 'access',
        catches:
          'A conversation can be filed for someone else, or without a yes.',
      },
    },
    async (_, batch) => {
      await share(sessionOn);
      const before = stored();
      expect((await send(batch)).statusCode).toBe(400);
      expect(stored()).toEqual(before);
    },
  );

  it(
    'says so when the route does not take it, instead of losing it',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A conversation that could not be filed is reported as saved.',
      },
    },
    async () => {
      const properties = { v: { const: 2 } };
      patchConfig({
        events: {
          [TRANSCRIPT_ROUTE]: {
            cmd: 'drain',
            schema: { properties },
            insiders: true,
          },
        },
      });
      await share(sessionOn);
      const res = await send(main);
      expect(res.statusCode).toBe(501);
      expect(res.json()).toMatchObject({ message: NO_ROUTE_ERROR });
      expect(queued()).toEqual([]);
    },
  );
});
