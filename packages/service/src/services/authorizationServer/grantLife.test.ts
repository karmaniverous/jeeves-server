/**
 * When a grant stops counting (spec 3.19 §5.2-§5.4; Decisions 130, 143): idle for `grantIdleDays` since its last refresh, its insider gone or without a login seed, or the credential issued before the server's or the insider's `sessionsValidFrom`.
 */

import type { Grant } from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import {
  GRANT_INSIDER,
  grantConfig,
  grantInsider,
} from '../../testing/authorizationServerFixture.js';
import {
  grantExpiresAt,
  grantInsider as insiderOf,
  grantRefusal,
} from './grantLife.js';

const DAY = 86_400_000;
const REFRESHED = Date.parse('2026-12-01T00:00:00.000Z');

const grant: Grant = {
  id: 'A'.repeat(22),
  insider: GRANT_INSIDER,
  clientId: 'https://claude.ai/oauth/claude-client.json',
  clientName: 'Claude',
  resource: 'mcp',
  permission: 'write',
  refresh: { current: 'a'.repeat(64) },
  createdAt: '2026-11-01T00:00:00.000Z',
  lastRefreshedAt: new Date(REFRESHED).toISOString(),
};

const config = grantConfig('/grants');

/** The config with the fixture insider changed. */
const withInsider = (change: Parameters<typeof grantInsider>[0]) =>
  grantConfig('/grants', {
    resolvedInsiders: [grantInsider(change)],
  });

describe('grantExpiresAt', () => {
  it('is grantIdleDays after the last refresh', () => {
    expect(grantExpiresAt(grant, 30)).toBe(REFRESHED + 30 * DAY);
    expect(grantExpiresAt(grant, 1)).toBe(REFRESHED + DAY);
  });
});

describe('grantRefusal', () => {
  const at = REFRESHED + DAY;

  it('lets a live grant count', () => {
    expect(grantRefusal(config, 30, grant, at, at)).toBeUndefined();
    expect(insiderOf(config, grant)?.email).toBe(GRANT_INSIDER);
  });

  it('refuses a grant idle since its last refresh, from the moment it expires', () => {
    const expiry = REFRESHED + 30 * DAY;
    expect(grantRefusal(config, 30, grant, expiry - 1, at)).toBeUndefined();
    expect(grantRefusal(config, 30, grant, expiry, at)).toBe('idle');
  });

  it.each([
    [
      'an insider no longer in config',
      grantConfig('/grants', { resolvedInsiders: [] }),
    ],
    ['an insider without a login seed', withInsider({ seed: '' })],
  ])('refuses %s', (_name, cfg) => {
    expect(grantRefusal(cfg, 30, grant, at, at)).toBe('insiderRemoved');
    expect(insiderOf(cfg, grant)).toBeUndefined();
  });

  it('finds the insider whatever the case of its email', () => {
    const cfg = withInsider({ email: 'Ann@Example.com' });
    expect(grantRefusal(cfg, 30, grant, at, at)).toBeUndefined();
  });

  it.each([
    [
      'the server-wide',
      (cut: string) => grantConfig('/grants', { sessionsValidFrom: cut }),
    ],
    ["the insider's", (cut: string) => withInsider({ sessionsValidFrom: cut })],
  ])(
    'refuses a credential issued before %s cut-off, not one issued at it',
    (_name, configAt) => {
      const cut = new Date(at).toISOString();
      expect(grantRefusal(configAt(cut), 30, grant, at, at - 1)).toBe('cutOff');
      expect(grantRefusal(configAt(cut), 30, grant, at, at)).toBeUndefined();
    },
  );
});
