/**
 * The render policy of a request: restricted for an MCP key, unrestricted
 * for every other caller (sessions, insider and machine keys, scoped or
 * not, share links, and callers with no credential).
 */

import type { FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';

import type { IdentityKind } from '../../auth/credentials.js';
import type { NormalizedScopes } from '../../config/types.js';
import { RESTRICTED_RENDER_HEADER } from '../../services/renderPolicy.js';
import { renderPolicyOf } from './requestRenderPolicy.js';

const scopes: NormalizedScopes = {
  allow: ['/j/**'],
  deny: [],
  explicitAllow: [],
  explicitDeny: [],
};

/** A request admitted with an identity of `kind` and scopes. */
const as = (kind: IdentityKind, scoped: boolean) =>
  ({
    headers: {},
    accessMode: 'insider',
    scopes: scoped ? [scopes] : [],
    access: {
      entry: 'fileContent',
      class: 'content',
      identity: { kind, name: 'n', seed: 's', scopes: scoped ? [scopes] : [] },
    },
  }) as unknown as FastifyRequest;

describe('renderPolicyOf', () => {
  it('restricts an MCP key, scoped or not', () => {
    expect(renderPolicyOf(as('mcpKey', true))).toBe('restricted');
    expect(renderPolicyOf(as('mcpKey', false))).toBe('restricted');
  });

  it.each(['session', 'machineKey', 'loginSeedKey'] as const)(
    'leaves a %s unrestricted, scoped or not',
    (kind) => {
      expect(renderPolicyOf(as(kind, true))).toBe('unrestricted');
      expect(renderPolicyOf(as(kind, false))).toBe('unrestricted');
    },
  );

  it("restricts a page the exporter's browser renders for an MCP caller, whoever it signs in as", () => {
    const request = {
      ...as('machineKey', false),
      headers: { [RESTRICTED_RENDER_HEADER]: '1' },
    } as unknown as FastifyRequest;
    expect(renderPolicyOf(request)).toBe('restricted');
  });

  it('leaves share links and callers with no credential unrestricted', () => {
    const outsider = {
      headers: {},
      accessMode: 'outsider',
      scopes: [scopes],
    } as unknown as FastifyRequest;
    expect(renderPolicyOf(outsider)).toBe('unrestricted');
    expect(renderPolicyOf({ headers: {} } as FastifyRequest)).toBe(
      'unrestricted',
    );
  });
});
