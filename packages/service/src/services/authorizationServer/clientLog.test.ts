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
