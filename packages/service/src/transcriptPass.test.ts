/**
 * A Claude transcript at `/event` through the real app (server spec 3.23, Designs 5 and 16): with a pass, its own session's transcript under its own person while sharing is on, and nothing else; with an MCP key, as before, unless the person turned sharing off. The answers are read with the Claude plugin's contracts.
 */

import fs from 'node:fs';

import {
  eventAnswerSchema,
  stdinEventSchema,
} from '@karmaniverous/jeeves-server-claude/contracts';
import { values } from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { INVALID_PASS_ERROR } from './auth/transcriptPass.js';
import { getConfig } from './config/index.js';
import { revokeGrant } from './services/authorizationServer/grants.js';
import { TRANSCRIPT_ROUTE } from './services/transcripts/allowed.js';
import { PASS_SESSION_ERROR } from './services/transcripts/receive.js';
import {
  forgetSharingFiles,
  sharingPathOf,
} from './services/transcripts/sharingFile.js';
import { WIRE_EMAILS } from './test/wire/wireFixture.js';
import { patchConfig } from './testing/grantWire.js';
import { bearer } from './testing/mcpClient.js';
import { MCP_KEYS } from './testing/mcpWire.js';
import {
  ANN,
  check,
  later,
  main,
  patchInsider,
  queued,
  sessionOff,
  stored,
  transcriptCalls,
  useTranscriptWire,
} from './testing/transcriptWire.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const wire = useTranscriptWire();
const { post, share, passOf, send } = transcriptCalls(wire);

describe('a pass at /event', () => {
  it("files its session's transcript under its own person", async () => {
    const pass = await passOf();
    const res = await send(pass, { ...main, participant: WIRE_EMAILS.scoped });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(eventAnswerSchema.parse(res.json())).toEqual({
      matched: TRANSCRIPT_ROUTE,
      sharing: 'on',
    });
    const [entry] = queued();
    expect(entry).toMatchObject({
      insider: ANN,
      transcript: { insider: ANN, session: values.SESSION_ID },
    });
    expect(stdinEventSchema.parse(entry.body)).toMatchObject({
      participant: null,
      identity: { insider: ANN, via: 'grant' },
    });
  });

  it('says it came by a key when an MCP key asked for it', async () => {
    const pass = await passOf(bearer(MCP_KEYS.scoped));
    expect((await send(pass)).statusCode).toBe(200);
    expect(queued()[0].body).toMatchObject({
      identity: { insider: WIRE_EMAILS.scoped, via: 'mcpKey' },
    });
  });

  it("follows its project's setting", async () => {
    const project = values.PROJECT;
    const pass = await passOf(undefined, {
      ...check,
      project,
      set: { level: 'project', sharing: 'on' },
      userConfirmed: true,
    });
    expect((await send(pass)).json()).toMatchObject({ sharing: 'on' });
    expect(queued()[0].transcript).toMatchObject({ project });
    await share({ project, set: { level: 'project', sharing: 'off' } });
    expect((await send(pass)).json()).toEqual({
      matched: null,
      sharing: 'off',
    });
  });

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
  ])('refuses %s', async (_name, body) => {
    const pass = await passOf();
    const before = stored();
    const res = await send(pass, body);
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ message: PASS_SESSION_ERROR });
    expect(stored()).toEqual(before);
  });

  it('is never replaced by a good key sent beside it', async () => {
    const pass = await passOf();
    const [said, signature] = pass.split('.');
    const other = Buffer.from(
      JSON.stringify({ session: 'other', exp: Date.now() + DAY }),
    ).toString('base64url');
    const key = { 'x-jeeves-event-key': MCP_KEYS.admin };
    for (const bad of [
      '',
      'x',
      said,
      `${pass}.x`,
      `${said}.${'0'.repeat(signature.length)}`,
      `${other}.${signature}`,
    ]) {
      const res = await send(bad, main, key);
      expect([bad, res.statusCode]).toEqual([bad, 401]);
      expect(res.json()).toMatchObject({ message: INVALID_PASS_ERROR });
    }
    const twice = { 'x-jeeves-transcript-pass': [pass, pass], ...key };
    expect((await post('/event', main, twice)).statusCode).toBe(401);
    expect(queued()).toEqual([]);
  });

  it('opens nothing else', async () => {
    const pass = await passOf();
    const asPass = { 'x-jeeves-transcript-pass': pass };
    expect((await share(check, asPass)).statusCode).toBe(401);
    expect((await share(check, bearer(pass))).statusCode).toBe(401);
  });

  it('ends with its grant, and with its MCP key', async () => {
    const byGrant = await passOf();
    const byKey = await passOf(bearer(MCP_KEYS.admin));
    await revokeGrant(wire.as, wire.grantId, 'insider', ANN);
    expect((await send(byGrant)).statusCode).toBe(401);
    expect((await send(byKey)).statusCode).toBe(200);
    patchInsider({ mcpSeed: 'rotated-seed' });
    expect((await send(byKey)).statusCode).toBe(401);
  });

  it('is renewed once a day old, so a session in use never stops', async () => {
    const first = await passOf();
    later(DAY - HOUR);
    expect((await send(first)).json()).not.toHaveProperty('pass');
    later(2 * HOUR);
    const { pass } = eventAnswerSchema.parse((await send(first)).json());
    expect(Date.parse(pass?.expiresAt ?? '')).toBe(Date.now() + 7 * DAY);
    later(6 * DAY);
    expect((await send(first)).statusCode).toBe(401);
    expect((await send(pass?.pass ?? '')).json()).toMatchObject({
      sharing: 'on',
    });
  });
});

describe('an MCP key at /event', () => {
  const key = { 'x-jeeves-event-key': MCP_KEYS.admin };

  it('files where nothing was chosen, since the key is a yes', async () => {
    const res = await post('/event', main, key);
    expect(res.json()).toEqual({ matched: TRANSCRIPT_ROUTE });
    expect(queued()).toHaveLength(1);
  });

  it('keeps nothing once sharing is off, and answers as if it had', async () => {
    await share(sessionOff);
    const before = stored();
    const res = await post('/event', main, key);
    // An older plugin would send a chunk that wasn't taken again forever.
    expect(res.json()).toEqual({ matched: TRANSCRIPT_ROUTE });
    expect(stored()).toEqual(before);
  });

  it("goes by the person's own setting for a chunk without a session", async () => {
    const { sessionId: _sessionId, ...nameless } = main;
    await post('/event', nameless, key);
    expect(queued()).toHaveLength(1);
    expect(queued()[0]).not.toHaveProperty('transcript');
    await share({ set: { level: 'person', sharing: 'off' } });
    await post('/event', nameless, key);
    expect(queued()).toHaveLength(1);
  });

  it('still files other events of a session that is off', async () => {
    const { events } = getConfig();
    const { cmd, insiders } = events[TRANSCRIPT_ROUTE];
    const type = 'jeeves.claude.record';
    const schema = { properties: { type: { const: type } } };
    patchConfig({ events: { ...events, other: { cmd, insiders, schema } } });
    await share(sessionOff);
    const res = await post('/event', { ...main, type }, key);
    expect(res.json()).toEqual({ matched: 'other' });
    expect(queued()).toHaveLength(1);
  });

  it('follows the setting of the person whose session it is', async () => {
    await share(sessionOff, bearer(MCP_KEYS.scoped));
    const before = stored();
    const theirs = { ...main, participant: WIRE_EMAILS.scoped };
    expect((await post('/event', theirs, key)).statusCode).toBe(200);
    expect(stored()).toEqual(before);
    await post('/event', main, key);
    expect(queued()).toHaveLength(1);
  });

  it('keeps nothing of a session whose person the operator stopped', async () => {
    await share(sessionOff, bearer(MCP_KEYS.scoped));
    patchInsider({ deny: ['/event'] }, WIRE_EMAILS.scoped);
    const before = stored();
    const theirs = { ...main, participant: WIRE_EMAILS.scoped };
    for (const sessionId of [main.sessionId, 'never-asked'])
      expect(
        (await post('/event', { ...theirs, sessionId }, key)).statusCode,
      ).toBe(200);
    expect(stored()).toEqual(before);
  });
});
