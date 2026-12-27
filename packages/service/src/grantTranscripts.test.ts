/**
 * `server_sharing` and its ticket through the real app (server spec 3.23, Designs 14 and 16): asked through a grant at any level or an MCP key and nothing else, turned on only with the person's yes, and its ticket traded once for a pass. The answers are read with the Claude plugin's contracts; the pass is `transcriptPass.test.ts`.
 */

import fs from 'node:fs';

import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import {
  passSchema,
  sharingAnswerSchema,
} from '@karmaniverous/jeeves-server-claude/contracts';
import { describe, expect, it, vi } from 'vitest';

import { bearerRequiredError } from './api/identityAccess.js';
import { createSessionCookie } from './auth/session.js';
import { INVALID_TICKET_ERROR } from './auth/transcriptPass.js';
import { getConfig } from './config/index.js';
import {
  CONFIRM_ON_ERROR,
  NO_ADDRESS_ERROR,
} from './routes/api/transcripts.js';
import { revokeGrant } from './services/authorizationServer/grants.js';
import {
  forgetSharingFiles,
  sharingPathOf,
} from './services/transcripts/sharingFile.js';
import { WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import { patchConfig } from './testing/grantWire.js';
import { bearer, connectMcp } from './testing/mcpClient.js';
import { MCP_KEYS } from './testing/mcpWire.js';
import {
  ANN,
  check,
  later,
  sessionOff,
  sessionOn,
  transcriptCalls,
  useTranscriptWire,
} from './testing/transcriptWire.js';

const DAY = 86_400_000;

const wire = useTranscriptWire();
const { share, trade, ticketOf, passOf, send } = transcriptCalls(wire);

describe('server_sharing', () => {
  it('answers through a read grant, with a ticket only once it is on', async () => {
    const asked = await share(check);
    expect(asked.statusCode).toBe(200);
    expect(asked.headers['cache-control']).toBe('no-store');
    expect(sharingAnswerSchema.parse(asked.json())).toEqual({
      instance: expect.stringContaining('(wire.test)') as string,
      publicUrl: 'https://wire.test',
      sharing: 'ask',
      level: null,
      tell: false,
    });
    expect((await share(sessionOn)).json()).toMatchObject({
      sharing: 'on',
      level: 'session',
      ticket: expect.any(String) as string,
    });
    expect((await share(check)).json()).toHaveProperty('ticket');
    expect((await share(sessionOff)).json()).not.toHaveProperty('ticket');
  });

  it('is the MCP tool server_sharing', async () => {
    const client = await connectMcp(wire.mcp.wire.app, wire.token);
    const result = await client.callTool({
      name: 'server_sharing',
      arguments: check,
    });
    await client.close();
    expect(sharingAnswerSchema.parse(JSON.parse(textOf(result)))).toMatchObject(
      { sharing: 'ask' },
    );
  });

  it('gives no ticket where no session is named', async () => {
    const res = await share({
      set: { level: 'person', sharing: 'on' },
      userConfirmed: true,
    });
    const answer = sharingAnswerSchema.parse(res.json());
    expect(answer).toMatchObject({ sharing: 'on', level: 'person' });
    expect(answer).not.toHaveProperty('ticket');
  });

  it('refuses a browser session', async () => {
    const cookie = `jeeves_session=${createSessionCookie(ANN, WIRE_SESSION_SECRET)}`;
    const res = await share(check, { cookie });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ message: bearerRequiredError('read') });
  });

  it.each(['session', 'project', 'person'] as const)(
    'turns nothing on for a %s without their yes',
    async (level) => {
      const set = { level, sharing: 'on' } as const;
      const res = await share({ ...check, project: 'p', set });
      expect(res.statusCode).toBe(428);
      expect(res.json()).toMatchObject({ message: CONFIRM_ON_ERROR });
      expect((await share(check)).json()).toMatchObject({ sharing: 'ask' });
    },
  );

  it('answers 501 without an HTTPS address', async () => {
    patchConfig({ publicUrl: 'http://wire.test' });
    const res = await share(check);
    expect(res.statusCode).toBe(501);
    expect(res.json()).toMatchObject({ message: NO_ADDRESS_ERROR });
  });
});

describe('a ticket', () => {
  it('is traded once', async () => {
    const ticket = await ticketOf();
    const res = await trade(ticket);
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const { expiresAt } = passSchema.parse(res.json());
    const days = (Date.parse(expiresAt) - Date.now()) / DAY;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThanOrEqual(7);
    const again = await trade(ticket);
    expect(again.statusCode).toBe(401);
    expect(again.json()).toMatchObject({ message: INVALID_TICKET_ERROR });
  });

  it('lasts ten minutes', async () => {
    const [first, second] = [await ticketOf(), await ticketOf()];
    later(9 * 60_000);
    expect((await trade(first)).statusCode).toBe(200);
    later(60_000);
    expect((await trade(second)).statusCode).toBe(401);
  });

  it.each([
    ['a grant', undefined],
    ['an MCP key', bearer(MCP_KEYS.admin)],
  ])("is not a pass, nor a pass a ticket (%s's)", async (_name, headers) => {
    const ticket = await ticketOf(headers);
    expect((await send(ticket)).statusCode).toBe(401);
    const pass = await passOf(headers);
    expect((await trade(pass)).statusCode).toBe(401);
  });

  it('ends with its grant', async () => {
    const ticket = await ticketOf();
    await revokeGrant(wire.as, wire.grantId, 'insider', ANN);
    expect((await trade(ticket)).statusCode).toBe(401);
  });
});

describe('transcriptSetting', () => {
  const put = (headers: object, payload: object) =>
    wire.mcp.wire.app.inject({
      method: 'PUT',
      url: '/api/transcript-setting',
      headers: { ...headers },
      payload,
    });
  const session = {
    cookie: `jeeves_session=${createSessionCookie(ANN, WIRE_SESSION_SECRET)}`,
  };
  const off = { set: { level: 'person', sharing: 'off' } };

  it("changes the person's own setting, which Claude's next check hears and the page shows", async () => {
    const res = await put(session, off);
    expect(res.headers['cache-control']).toBe('no-store');
    const settings = { sharing: 'off', projects: [], sessions: [] };
    expect(res.json()).toEqual(settings);
    expect((await share(check)).json()).toMatchObject({
      sharing: 'off',
      level: 'person',
      // They set it themselves.
      tell: false,
    });
    const page = await wire.mcp.wire.app.inject({
      url: '/api/claude',
      headers: session,
    });
    expect(page.json()).toMatchObject({ transcriptSharing: settings });
  });

  it.each([
    ['a connected app', () => bearer(wire.token), off, 401],
    [
      'a session turned on, which is done in the conversation',
      () => session,
      { set: { level: 'session', id: 's', sharing: 'on' } },
      400,
    ],
  ])('refuses %s', async (_, headers, body, status) => {
    expect((await put(headers(), body)).statusCode).toBe(status);
    expect((await share(check)).json()).toMatchObject({ sharing: 'ask' });
  });

  it("leaves the dashboard working where the settings can't be read", async () => {
    const error = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const file = sharingPathOf(getConfig().eventQueuePath);
    fs.writeFileSync(file, '{');
    forgetSharingFiles();
    try {
      const page = await wire.mcp.wire.app.inject({
        url: '/api/claude',
        headers: session,
      });
      expect(page.json()).toMatchObject({ transcriptSharing: null });
      expect(error).toHaveBeenCalledOnce();
    } finally {
      fs.rmSync(file);
      error.mockRestore();
    }
  });
});
