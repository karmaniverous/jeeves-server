/**
 * `server_transcript` through the real app (server spec 3.23, Design 18): a project's main chat, whose network refuses the instance, sent by a hook through the person's connector. Filed as with a pass, under that person, while sharing is on; else nothing is, and Claude hears why.
 */

import fs from 'node:fs';

import { textOf } from '@karmaniverous/jeeves/mcp/testing';
import { stdinEventSchema } from '@karmaniverous/jeeves-server-claude/contracts';
import {
  transcriptBatch,
  values,
} from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { bearerRequiredError } from './api/identityAccess.js';
import { createSessionCookie } from './auth/session.js';
import { getConfig } from './config/index.js';
import { BATCH_ERROR, NO_ROUTE_ERROR } from './routes/api/transcripts.js';
import { TRANSCRIPT_ROUTE } from './services/transcripts/allowed.js';
import {
  forgetSharingFiles,
  sharingPathOf,
} from './services/transcripts/sharingFile.js';
import { WIRE_EMAILS, WIRE_SESSION_SECRET } from './test/wire/wireFixture.js';
import { patchConfig } from './testing/grantWire.js';
import { bearer, connectMcp } from './testing/mcpClient.js';
import { MCP_KEYS } from './testing/mcpWire.js';
import {
  ANN,
  check,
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

const { main, withoutProject } = transcriptBatch.valid;

/** Send a batch, as the plugin's hook does. */
const send = (batch: object, headers: object = bearer(wire.token)) =>
  post('/api/transcript', { batch: JSON.stringify(batch) }, headers);

describe('server_transcript', () => {
  it('files a main chat under the person of a read grant', async () => {
    await share(sessionOn);
    const chunk = { ...main.chunk, participant: WIRE_EMAILS.scoped };
    const res = await send({ ...main, chunk });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toEqual({});
    const [entry] = queued();
    expect(entry).toMatchObject({
      insider: ANN,
      transcript: {
        insider: ANN,
        session: values.SESSION_ID,
        project: main.project,
      },
    });
    expect(stdinEventSchema.parse(entry.body)).toMatchObject({
      participant: null,
      lines: main.chunk.lines,
      identity: { insider: ANN, via: 'grant' },
    });
  });

  it("files under the person of an MCP key, and says it was the key's", async () => {
    const headers = bearer(MCP_KEYS.scoped);
    await share(sessionOn, headers);
    expect((await send(withoutProject, headers)).json()).toEqual({});
    expect(queued()[0].body).toMatchObject({
      identity: { insider: WIRE_EMAILS.scoped, via: 'mcpKey' },
    });
  });

  it("answers a hook's output, as the MCP tool, whatever comes of it", async () => {
    const client = await connectMcp(wire.mcp.wire.app, wire.token);
    const call = async () => {
      const result = await client.callTool({
        name: 'server_transcript',
        arguments: { batch: JSON.stringify(main) },
      });
      expect(result.isError).not.toBe(true);
      expect(result.content).toHaveLength(1);
      return JSON.parse(textOf(result)) as unknown;
    };
    expect(await call()).toEqual({
      hookSpecificOutput: {
        hookEventName: 'PostToolUse',
        additionalContext: expect.stringContaining('"ask"') as string,
      },
    });
    await share(sessionOn);
    expect(await call()).toEqual({});
    await client.close();
  });

  it("follows its project's setting", async () => {
    const { project } = main;
    const set = { level: 'project', sharing: 'on' } as const;
    await share({ ...check, project, set, userConfirmed: true });
    expect((await send(main)).json()).toEqual({});
    // Another project's, for all the server knows.
    expect((await send(withoutProject)).json()).not.toEqual({});
    expect(queued()).toHaveLength(1);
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
    'stores and logs nothing once sharing is %s, and Claude hears it',
    async (sharing, change) => {
      await share(sessionOn);
      await change();
      const before = stored();
      const res = await send(main);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        hookSpecificOutput: {
          additionalContext: expect.stringContaining(`"${sharing}"`) as string,
        },
      });
      expect(stored()).toEqual(before);
    },
  );

  it.each([
    ['text of anything else', 'x'],
    ['no chunk', JSON.stringify(transcriptBatch.invalid.withoutChunk)],
    ['a later version', JSON.stringify({ ...main, v: 2 })],
    ['another event', JSON.stringify(transcriptBatch.invalid.otherType)],
  ])('refuses %s', async (_, batch) => {
    await share(sessionOn);
    const before = stored();
    const res = await post('/api/transcript', { batch }, bearer(wire.token));
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ message: BATCH_ERROR });
    expect(stored()).toEqual(before);
  });

  it('says so when the route does not take it, instead of losing it', async () => {
    const properties = { type: { const: main.chunk.type }, v: { const: 2 } };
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
  });

  it('takes nothing from a browser session', async () => {
    const cookie = `jeeves_session=${createSessionCookie(ANN, WIRE_SESSION_SECRET)}`;
    const res = await send(main, { cookie });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ message: bearerRequiredError('read') });
  });
});
