/**
 * Tickets and passes for Claude transcripts (server spec 3.23, Design 16). A ticket goes through the conversation, in the answer of `sharing`: it is traded once, within ten minutes, for a pass. A pass goes only between the Claude plugin's hooks and the server, in `X-Jeeves-Transcript-Pass`: for seven days it files the transcript of its one session at `/event`, and opens nothing else. Both carry the session, its project and their end, and are signed as upload links are (`issuerLinks.ts`), so the signature names the person, and both end with the grant or MCP key they came from. The ids of traded tickets are kept in memory. Reads the running authorization server's grants.
 *
 * @packageDocumentation
 */

import { randomUUID } from 'node:crypto';

import type { TranscriptPass } from '@karmaniverous/jeeves-server-core';
import { z } from 'zod';

import { Unauthorized } from '../api/errors.js';
import type { RuntimeConfig } from '../config/types.js';
import { createTtlStateMap } from '../services/ttlStateMap.js';
import { parseJsonObject } from '../util/jsonl.js';
import type { Identity } from './credentials.js';
import {
  issuerLinkKey,
  type LinkLabels,
  type LinkSigner,
  linkSignerOf,
  resolveLinkIssuer,
} from './issuerLinks.js';

/** The header a pass travels in (lower case, as Node gives headers). */
export const TRANSCRIPT_PASS_HEADER = 'x-jeeves-transcript-pass';

/** Message of `SERVER_UNAUTHORIZED` for a pass that isn't good (any more). */
export const INVALID_PASS_ERROR = 'Invalid X-Jeeves-Transcript-Pass';

/** Message of `SERVER_UNAUTHORIZED` for a ticket that can't be traded. */
export const INVALID_TICKET_ERROR =
  'This ticket was used, has expired or was never valid: call server_sharing again for a new one';

/** How long a ticket can be traded (ms). */
export const TICKET_TTL_MS = 10 * 60_000;

/** How long a pass files (ms). */
export const PASS_TTL_MS = 7 * 86_400_000;

/** How old a pass is when the answer to a send brings a new one (ms). */
export const PASS_RENEWAL_MS = 86_400_000;

/** The labels a ticket's seed is derived under. */
const TICKET_LABELS: LinkLabels = {
  own: 'jeeves-server:transcript-ticket',
  grant: 'jeeves-server:grant-transcript-ticket',
};

/** The labels a pass's seed is derived under. */
const PASS_LABELS: LinkLabels = {
  own: 'jeeves-server:transcript-pass',
  grant: 'jeeves-server:grant-transcript-pass',
};

/** What a ticket and a pass are for. */
const subjectSchema = z.strictObject({
  /** The session's id. */
  session: z.string(),
  /** Its project, when `sharing` was told one. */
  project: z.string().optional(),
  /** When it ends (Unix ms). */
  exp: z.int(),
  /** A ticket's own id, so that it is traded once. */
  id: z.string().optional(),
});

/** What a ticket and a pass are for. */
type Subject = z.infer<typeof subjectSchema>;

/** The session a ticket or pass is made for. */
export type PassSession = Pick<Subject, 'project' | 'session'>;

/** An insider acting through a grant or an MCP key: who gets a ticket. */
export type Connector = Identity & { kind: 'grant' | 'mcpKey'; email: string };

/** A pass as its request gives it. */
export interface HeldPass extends PassSession {
  /** Whose it is: the grant or MCP key it came from. */
  connector: Connector;
  /** When it ends (Unix ms). */
  exp: number;
}

/**
 * Whether an identity is an insider's grant or MCP key.
 *
 * @param identity - The identity.
 * @returns Whether it is.
 */
export const isConnector = (
  identity: Identity | undefined,
): identity is Connector =>
  (identity?.kind === 'grant' || identity?.kind === 'mcpKey') &&
  identity.email !== undefined;

/** `<what it says>.<signature>`, both safe in a header. */
function sealed(
  signer: LinkSigner,
  labels: LinkLabels,
  subject: Subject,
): string {
  const said = Buffer.from(JSON.stringify(subject)).toString('base64url');
  return `${said}.${issuerLinkKey(signer, labels, said)}`;
}

/** Who signed a ticket or pass, and what it is for; undefined when it isn't good. */
function opened(
  config: RuntimeConfig,
  labels: LinkLabels,
  token: string,
  now: number,
): (Subject & { connector: Connector }) | undefined {
  const [said, key, ...rest] = token.split('.');
  if (!said || !key || rest.length > 0) return undefined;
  const connector = resolveLinkIssuer(config, key, (signer) =>
    issuerLinkKey(signer, labels, said),
  );
  // Only an insider's connector is ever given one.
  if (!isConnector(connector)) return undefined;
  const { data } = subjectSchema.safeParse(
    parseJsonObject(Buffer.from(said, 'base64url').toString('utf8')),
  );
  return data && data.exp > now ? { ...data, connector } : undefined;
}

/** What a connector signs with. */
function signerOf(config: RuntimeConfig, connector: Connector): LinkSigner {
  const signer = linkSignerOf(config, connector);
  if (!signer) throw new Unauthorized('An identity is required');
  return signer;
}

/**
 * A ticket for a session.
 *
 * @param config - Runtime config.
 * @param connector - Who asked.
 * @param session - The session, and its project if known.
 * @param now - The time (ms).
 * @returns The ticket.
 */
export const ticketFor = (
  config: RuntimeConfig,
  connector: Connector,
  { session, project }: PassSession,
  now: number,
): string =>
  sealed(signerOf(config, connector), TICKET_LABELS, {
    session,
    project,
    exp: now + TICKET_TTL_MS,
    id: randomUUID(),
  });

/** A pass for a session. */
function passFor(
  config: RuntimeConfig,
  connector: Connector,
  { session, project }: PassSession,
  now: number,
): TranscriptPass {
  const exp = now + PASS_TTL_MS;
  return {
    pass: sealed(signerOf(config, connector), PASS_LABELS, {
      session,
      project,
      exp,
    }),
    expiresAt: new Date(exp).toISOString(),
  };
}

/** The tickets traded, until they would have expired. */
const traded = createTtlStateMap<true>(TICKET_TTL_MS);

/**
 * Trade a ticket for a pass.
 *
 * @param config - Runtime config.
 * @param ticket - The ticket.
 * @param now - The time (ms).
 * @returns The pass.
 * @throws `SERVER_UNAUTHORIZED` (401) when it was traded before, has expired
 *   or is no ticket, or the connector it came from is gone.
 */
export function tradeTicket(
  config: RuntimeConfig,
  ticket: string,
  now: number,
): TranscriptPass {
  const found = opened(config, TICKET_LABELS, ticket, now);
  if (!found?.id || traded.peek(found.id))
    throw new Unauthorized(INVALID_TICKET_ERROR);
  traded.store(found.id, true);
  return passFor(config, found.connector, found, now);
}

/**
 * The pass a request to `/event` carries.
 *
 * @param config - Runtime config.
 * @param header - The header as received (repeated: an array, refused).
 * @param now - The time (ms).
 * @returns The pass.
 * @throws `SERVER_UNAUTHORIZED` (401) when it isn't good. The caller never
 *   tries another credential instead: it can be someone else's.
 */
export function heldPass(
  config: RuntimeConfig,
  header: string | string[],
  now: number,
): HeldPass {
  const found =
    typeof header === 'string'
      ? opened(config, PASS_LABELS, header.trim(), now)
      : undefined;
  if (!found) throw new Unauthorized(INVALID_PASS_ERROR);
  return found;
}

/**
 * The pass that takes over from one more than a day old.
 *
 * @param config - Runtime config.
 * @param held - The pass a request carried.
 * @param now - The time (ms).
 * @returns The new pass, or undefined while the old one is young.
 */
export const renewedPass = (
  config: RuntimeConfig,
  held: HeldPass,
  now: number,
): TranscriptPass | undefined =>
  held.exp - now < PASS_TTL_MS - PASS_RENEWAL_MS
    ? passFor(config, held.connector, held, now)
    : undefined;
