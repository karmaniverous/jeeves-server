import fs from 'node:fs';

import { eventAnswerSchema } from '@karmaniverous/jeeves-server-claude/contracts';
import { describe, expect, it, vi } from 'vitest';

import { PASS_TTL_MS } from './auth/transcriptPass.js';
import { getConfig } from './config/index.js';
import { revokeGrant } from './services/authorizationServer/grants.js';
import { TRANSCRIPT_ROUTE } from './services/transcripts/allowed.js';
import { PASS_SESSION_ERROR } from './services/transcripts/receive.js';
import {
  forgetSharingFiles,
  sharingPathOf,
} from './services/transcripts/sharingFile.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import { bearer } from './testing/mcpClient.js';
import { MCP_KEYS } from './testing/mcpWire.js';
import {
  ANN,
  check,
  main,
  patchInsider,
  sessionOff,
  stored,
  transcriptCalls,
  useTranscriptWire,
} from './testing/transcriptWire.js';

const wire = useTranscriptWire();
const { post, share, passOf, send } = transcriptCalls(wire);

describe('a pass at /event', () => {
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
    'stores and logs nothing once sharing is %s',
    {
      meta: {
        harm: 'access',
        catches:
          'A conversation is saved after the person switched saving off.',
      },
    },
    async (sharing, change) => {
      const pass = await passOf();
      await change();
      const before = stored();
      const res = await send(pass);
      expect(res.statusCode).toBe(200);
      expect(eventAnswerSchema.parse(res.json())).toEqual({
        matched: null,
        sharing,
      });
      expect(stored()).toEqual(before);
    },
  );

  it.each([
    ["another session's transcript", { ...main, sessionId: 'other' }],
    ['another event', { ...main, type: 'jeeves.claude.record' }],
  ])(
    'refuses %s',
    {
      meta: {
        harm: 'access',
        catches:
          'A pass for one conversation files another, or other kinds of events.',
      },
    },
    async (_name, body) => {
      const pass = await passOf();
      const before = stored();
      const res = await send(pass, body);
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ message: PASS_SESSION_ERROR });
      expect(stored()).toEqual(before);
    },
  );

  it(
    'ends after its seven days',
    {
      meta: {
        harm: 'access',
        catches: 'A copied pass files conversations for ever.',
      },
    },
    async () => {
      const pass = await passOf();
      vi.useFakeTimers({
        toFake: ['Date'],
        now: Date.now() + PASS_TTL_MS - 60_000,
      });
      expect((await send(pass)).statusCode).toBe(200);
      vi.advanceTimersByTime(120_000);
      expect((await send(pass)).statusCode).toBe(401);
    },
  );

  it(
    'opens nothing else',
    {
      meta: {
        harm: 'access',
        catches:
          'A pass for sending conversations opens other parts of the instance.',
      },
    },
    async () => {
      const pass = await passOf();
      const asPass = { 'x-jeeves-transcript-pass': pass };
      expect((await share(check, asPass)).statusCode).toBe(401);
      expect((await share(check, bearer(pass))).statusCode).toBe(401);
    },
  );

  it(
    'ends with its grant, and with its MCP key',
    {
      meta: {
        harm: 'access',
        catches: 'A pass works after its app was disconnected.',
      },
    },
    async () => {
      const byGrant = await passOf();
      const byKey = await passOf(bearer(MCP_KEYS.admin));
      await revokeGrant(wire.as, wire.grantId, 'insider', ANN);
      expect((await send(byGrant)).statusCode).toBe(401);
      expect((await send(byKey)).statusCode).toBe(200);
      patchInsider({ mcpSeed: 'rotated-seed' });
      expect((await send(byKey)).statusCode).toBe(401);
    },
  );
});

describe('an MCP key at /event', () => {
  const key = { 'x-jeeves-event-key': MCP_KEYS.admin };

  it(
    'keeps nothing once sharing is off, and answers as if it had',
    {
      meta: {
        harm: 'access',
        catches:
          'A key files a conversation although the person switched saving off.',
      },
    },
    async () => {
      await share(sessionOff);
      const before = stored();
      const res = await post('/event', main, key);
      // An older plugin would send a chunk that wasn't taken again forever.
      expect(res.json()).toEqual({ matched: TRANSCRIPT_ROUTE });
      expect(stored()).toEqual(before);
    },
  );

  it(
    'keeps nothing of a session whose person the operator stopped',
    {
      meta: {
        harm: 'access',
        catches:
          'Conversations are saved for a person whom the operator stopped.',
      },
    },
    async () => {
      await share(sessionOff, bearer(MCP_KEYS.scoped));
      patchInsider({ deny: ['/event'] }, WIRE_EMAILS.scoped);
      const before = stored();
      const theirs = { ...main, participant: WIRE_EMAILS.scoped };
      for (const sessionId of [main.sessionId, 'never-asked'])
        expect(
          (await post('/event', { ...theirs, sessionId }, key)).statusCode,
        ).toBe(200);
      expect(stored()).toEqual(before);
    },
  );
});
