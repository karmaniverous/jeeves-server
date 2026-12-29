import { passSchema } from '@karmaniverous/jeeves-server-claude/contracts';
import { describe, expect, it } from 'vitest';

import { createSessionCookie } from './auth/session.js';
import { INVALID_TICKET_ERROR } from './auth/transcriptPass.js';
import { CONFIRM_ON_ERROR } from './routes/api/transcripts.js';
import { WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import { bearer } from './testing/mcpClient.js';
import { MCP_KEYS } from './testing/mcpWire.js';
import {
  ANN,
  check,
  transcriptCalls,
  useTranscriptWire,
} from './testing/transcriptWire.js';

const DAY = 86_400_000;

const wire = useTranscriptWire();
const { share, trade, ticketOf, passOf, send } = transcriptCalls(wire);

describe('server_sharing', () => {
  it.each(['session', 'project', 'person'] as const)(
    'turns nothing on for a %s without their yes',
    {
      meta: {
        harm: 'access',
        catches:
          "Claude can switch the saving of conversations on without the person's yes.",
      },
    },
    async (level) => {
      const set = { level, sharing: 'on' } as const;
      const res = await share({ ...check, project: 'p', set });
      expect(res.statusCode).toBe(428);
      expect(res.json()).toMatchObject({ message: CONFIRM_ON_ERROR });
      expect((await share(check)).json()).toMatchObject({ sharing: 'ask' });
    },
  );
});

describe('a ticket', () => {
  it(
    'is traded once',
    {
      meta: {
        harm: 'access',
        catches:
          'A ticket that has been used can be exchanged for a second pass.',
      },
    },
    async () => {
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
    },
  );

  it.each([
    ['a grant', undefined],
    ['an MCP key', bearer(MCP_KEYS.admin)],
  ])(
    "is not a pass, nor a pass a ticket (%s's)",
    {
      meta: {
        harm: 'access',
        catches:
          "A ticket, which appears in Claude's context, works as a pass for sending transcripts.",
      },
    },
    async (_name, headers) => {
      const ticket = await ticketOf(headers);
      expect((await send(ticket)).statusCode).toBe(401);
      const pass = await passOf(headers);
      expect((await trade(pass)).statusCode).toBe(401);
    },
  );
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

  it.each([
    ['a connected app', () => bearer(wire.token), off, 401],
    [
      'a session turned on, which is done in the conversation',
      () => session,
      { set: { level: 'session', id: 's', sharing: 'on' } },
      400,
    ],
  ])(
    'refuses %s',
    {
      meta: {
        harm: 'access',
        catches:
          "A connected app can change whether a person's conversations are saved.",
      },
    },
    async (_, headers, body, status) => {
      expect((await put(headers(), body)).statusCode).toBe(status);
      expect((await share(check)).json()).toMatchObject({ sharing: 'ask' });
    },
  );
});
