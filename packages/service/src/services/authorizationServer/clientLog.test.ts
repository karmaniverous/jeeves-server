/**
 * The service-log line of an authorize request's client (spec 3.19 §6.7,
 * Decision 159): its level, text, source or reason, and a `client_id` that
 * can't forge a line or run past 300 characters.
 */

import { describe, expect, it, vi } from 'vitest';

import { logClientOutcome } from './clientLog.js';

const logger = () => ({ info: vi.fn(), warn: vi.fn() });

describe('logClientOutcome', () => {
  it.each(['static', 'config', 'known'] as const)(
    'logs an allowed client at info with its source (%s)',
    (source) => {
      const log = logger();
      logClientOutcome(log, { clientId: 'https://a.example/c.json', source });
      expect(log.info).toHaveBeenCalledExactlyOnceWith(
        `OAuth client allowed: "https://a.example/c.json" (${source})`,
      );
      expect(log.warn).not.toHaveBeenCalled();
    },
  );

  it.each(['notAllowed', 'metadata', 'redirect'] as const)(
    'logs a refused client at warn with its reason (%s)',
    (refused) => {
      const log = logger();
      logClientOutcome(log, { clientId: 'https://a.example/c.json', refused });
      expect(log.warn).toHaveBeenCalledExactlyOnceWith(
        `OAuth client refused: "https://a.example/c.json" (${refused})`,
      );
      expect(log.info).not.toHaveBeenCalled();
    },
  );

  it.each([
    [{ reason: 'address_refused' }, 'metadata: address_refused'],
    [{ reason: 'redirect', status: 302 }, 'metadata: redirect 302'],
    [{ reason: 'http_status', status: 403 }, 'metadata: http_status 403'],
    [{ reason: 'too_large' }, 'metadata: too_large'],
    [{ reason: 'timeout' }, 'metadata: timeout'],
    [{ reason: 'network' }, 'metadata: network'],
    [{ reason: 'invalid_metadata' }, 'metadata: invalid_metadata'],
    [{ reason: 'client_id_mismatch' }, 'metadata: client_id_mismatch'],
  ] as const)(
    'names why a metadata fetch failed (%o, Decision 165)',
    (failure, reason) => {
      const log = logger();
      logClientOutcome(log, {
        clientId: 'https://a.example/c.json',
        refused: 'metadata',
        failure,
      });
      expect(log.warn).toHaveBeenCalledExactlyOnceWith(
        `OAuth client refused: "https://a.example/c.json" (${reason})`,
      );
    },
  );

  it.each(['notAllowed', 'redirect'] as const)(
    'names no fetch failure on a %s refusal',
    (refused) => {
      const log = logger();
      logClientOutcome(log, {
        clientId: 'https://a.example/c.json',
        refused,
        failure: { reason: 'http_status', status: 403 },
      });
      expect(log.warn).toHaveBeenCalledExactlyOnceWith(
        `OAuth client refused: "https://a.example/c.json" (${refused})`,
      );
    },
  );

  it('writes a client_id with CR, LF and quotes as one JSON-quoted line', () => {
    const log = logger();
    logClientOutcome(log, {
      clientId: 'x"\r\nOAuth client allowed: "forged" (known)',
      refused: 'notAllowed',
    });
    const [line] = log.warn.mock.calls[0] as [string];
    expect(line).not.toMatch(/[\r\n]/);
    expect(line).toBe(
      'OAuth client refused: "x\\"\\r\\nOAuth client allowed: \\"forged\\" (known)" (notAllowed)',
    );
  });

  it('cuts the client_id to 300 characters', () => {
    const log = logger();
    logClientOutcome(log, { clientId: 'a'.repeat(400), refused: 'notAllowed' });
    const [line] = log.warn.mock.calls[0] as [string];
    const quoted = /^OAuth client refused: (".*") \(notAllowed\)$/.exec(
      line,
    )![1];
    expect(Array.from(JSON.parse(quoted) as string)).toHaveLength(300);
  });
});
