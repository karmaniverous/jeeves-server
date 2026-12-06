/**
 * Calls to the wire app as the callers a full-app test needs (an unscoped insider's session, the primary machine key, the same insider's MCP key), with the reply read once: status, the error code, the parsed body and its key order, and the raw bytes. Test support.
 *
 * @packageDocumentation
 */

import { computeInsiderKey } from '@karmaniverous/jeeves-server-core';
import type { FastifyInstance } from 'fastify';

import { createSessionCookie } from '../auth/session.js';
import {
  WIRE_EMAILS,
  WIRE_SEEDS,
  WIRE_SESSION_SECRET,
} from '../test/wire/wireFixture.js';
import { jsonBody, MCP_KEYS } from './mcpWire.js';

/** Headers of a request; `x-test-key` is sent as the `k` query parameter. */
export type CallHeaders = Record<string, string>;

/** The unscoped insider's browser session. */
export const adminSession = (): CallHeaders => ({
  cookie: `jeeves_session=${createSessionCookie(WIRE_EMAILS.admin, WIRE_SESSION_SECRET)}`,
});

/** The primary machine key, as an insider key in the URL. */
export const MACHINE_KEY: CallHeaders = {
  'x-test-key': computeInsiderKey(WIRE_SEEDS.primary),
};

/** The unscoped insider's MCP key. */
export const ADMIN_BEARER: CallHeaders = {
  authorization: `Bearer ${MCP_KEYS.admin}`,
};

/** A reply, read. */
export interface CallReply {
  status: number;
  /** The standard error body's `code`. */
  code: string | undefined;
  /** The JSON body (`{}` for any other content type). */
  body: Record<string, unknown>;
  /** The body's keys, in the order sent. */
  keys: string[];
  raw: Buffer;
}

/**
 * Send one request to the app.
 *
 * @param app - The app.
 * @param method - HTTP method.
 * @param url - The URL.
 * @param headers - The caller (default: the admin session).
 * @param payload - A JSON body, or raw bytes.
 * @returns The reply.
 */
export async function call(
  app: FastifyInstance,
  method: 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT',
  url: string,
  headers: CallHeaders = adminSession(),
  payload?: object,
): Promise<CallReply> {
  const { 'x-test-key': key, ...rest } = headers;
  const res = await app.inject({
    method,
    url: key ? `${url}${url.includes('?') ? '&' : '?'}k=${key}` : url,
    headers: {
      ...rest,
      ...(Buffer.isBuffer(payload)
        ? { 'content-type': 'application/octet-stream' }
        : {}),
    },
    ...(payload === undefined ? {} : { payload }),
  });
  const body = jsonBody<Record<string, unknown>>(res);
  return {
    status: res.statusCode,
    code: typeof body['code'] === 'string' ? body['code'] : undefined,
    body,
    keys: Object.keys(body),
    raw: res.rawPayload,
  };
}
