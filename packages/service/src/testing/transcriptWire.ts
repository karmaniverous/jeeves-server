/**
 * Test harness for transcripts under a person's own sign-in (server spec 3.23, Design 16): the MCP wire with the authorization server on, a transcript route, and the admin's grant at the lowest level; the calls Claude and the plugin's hooks make, and what is stored. Test-only.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import {
  passSchema,
  sharingAnswerSchema,
} from '@karmaniverous/jeeves-server-claude/contracts';
import {
  sharingInput,
  transcriptChunk,
} from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
import type { SharingBody } from '@karmaniverous/jeeves-server-core';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';

import { getConfig } from '../config/index.js';
import type { QueueEntry } from '../config/types.js';
import type { ActiveAuthorizationServer } from '../services/authorizationServer/runtime.js';
import { TRANSCRIPT_ROUTE } from '../services/transcripts/allowed.js';
import { forgetSharingFiles } from '../services/transcripts/sharingFile.js';
import { WIRE_EMAILS } from '../test/wire/wireFixture.js';
import {
  disableAuthorizationServer,
  enableAuthorizationServer,
  grantFor,
  patchConfig,
} from './grantWire.js';
import { bearer } from './mcpClient.js';
import { type McpWire, startMcpWire } from './mcpWire.js';

/** The person whose grant the tests hold. */
export const ANN = WIRE_EMAILS.admin;

/** A chunk of the session `check` asks about. */
export const { main } = transcriptChunk.valid;

/** `sharing` bodies: how the session stands, and turning it on. */
export const { check, sessionOn } = sharingInput.valid;

/** The `sharing` body that turns the session off. */
export const sessionOff = {
  ...check,
  set: { level: 'session', sharing: 'off' },
} satisfies SharingBody;

/** The running wire, set anew for each test. */
export interface TranscriptWire {
  /** The MCP wire. */
  mcp: McpWire;
  /** The running authorization server. */
  as: ActiveAuthorizationServer;
  /** The access token of Ann's read grant. */
  token: string;
  /** That grant's id. */
  grantId: string;
}

/**
 * Run the wire for a test file: started before its tests, and set back
 * before each.
 *
 * @returns The wire, filled in before each test.
 */
export function useTranscriptWire(): TranscriptWire {
  const wire = {} as TranscriptWire;
  beforeAll(async () => {
    wire.mcp = await startMcpWire();
  });
  beforeEach(async () => {
    wire.mcp.wire.reset();
    wire.mcp.apply();
    forgetSharingFiles();
    wire.as = await enableAuthorizationServer(wire.mcp);
    patchConfig({
      events: {
        [TRANSCRIPT_ROUTE]: {
          cmd: 'drain',
          schema: { properties: { type: { const: main.type } } },
          insiders: true,
        },
      },
    });
    // The lowest level: it is whose transcript it is, not what they may write.
    const { grant, tokens } = await grantFor(wire.as, 'read');
    wire.token = tokens.accessToken;
    wire.grantId = grant.id;
  });
  afterEach(() => {
    vi.useRealTimers();
    disableAuthorizationServer(wire.mcp);
  });
  afterAll(async () => {
    await wire.mcp.wire.close();
  });
  return wire;
}

/**
 * Change an insider's own entry in the config.
 *
 * @param change - The fields to set.
 * @param insider - Whose (default Ann's).
 */
export function patchInsider(change: object, insider: string = ANN): void {
  const { insiders } = JSON.parse(
    fs.readFileSync(getConfig().configPath, 'utf8'),
  ) as { insiders: Record<string, object> };
  patchConfig({
    insiders: { ...insiders, [insider]: { ...insiders[insider], ...change } },
  });
}

/**
 * Move the clock on.
 *
 * @param ms - By how much.
 */
export function later(ms: number): void {
  const at = Date.now() + ms;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at);
}

/**
 * The calls Claude and the hooks make.
 *
 * @param wire - The wire.
 * @returns The calls.
 */
export function transcriptCalls(wire: TranscriptWire) {
  const post = (url: string, payload: object, headers: object = {}) =>
    wire.mcp.wire.app.inject({
      method: 'POST',
      url,
      payload,
      headers: { ...headers },
    });
  const share = (body: SharingBody, headers: object = bearer(wire.token)) =>
    post('/api/transcript-sharing', body, headers);
  const trade = (ticket: string) => post('/api/transcript-pass', { ticket });
  /** Set sharing (the session on, by default) and take the answer's ticket. */
  const ticketOf = async (headers?: object, body: SharingBody = sessionOn) =>
    sharingAnswerSchema.parse((await share(body, headers)).json()).ticket ?? '';
  /** A pass for the session, as the hooks get one. */
  const passOf = async (headers?: object, body?: SharingBody) =>
    passSchema.parse((await trade(await ticketOf(headers, body))).json()).pass;
  /** Send an event with a pass. */
  const send = (pass: string, body: object = main, headers: object = {}) =>
    post('/event', body, { 'x-jeeves-transcript-pass': pass, ...headers });
  return { post, share, trade, ticketOf, passOf, send };
}

const lines = (file: string): unknown[] =>
  fs.existsSync(file)
    ? fs
        .readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as unknown)
    : [];

/**
 * The queue's entries.
 *
 * @returns Them.
 */
export const queued = () => lines(getConfig().eventQueuePath) as QueueEntry[];

/**
 * How many entries the queue and the event log hold, to see that nothing
 * was added.
 *
 * @returns Both counts.
 */
export const stored = (): number[] => [
  queued().length,
  lines(getConfig().eventLogPath).length,
];
