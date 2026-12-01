/**
 * The render policy of a request: an identity's or share signer's scopes,
 * the narrowest for a caller with neither, and an export token honoured
 * only from the `_internal` key.
 */

import type { FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';

import type { Identity } from '../../auth/credentials.js';
import type { NormalizedScopes } from '../../config/types.js';
import { issueRenderPolicyToken } from '../../services/renderPolicyTokens.js';
import { renderPolicyOf } from './requestRenderPolicy.js';

const scopes: NormalizedScopes = {
  allow: ['/j/**'],
  deny: [],
  explicitAllow: [],
  explicitDeny: [],
};

const identity = (kind: Identity['kind'], name: string): Identity => ({
  kind,
  name,
  seed: 's',
  scopes: [],
});

const request = (fields: Partial<FastifyRequest>) =>
  fields as unknown as FastifyRequest;

describe('renderPolicyOf', () => {
  it('follows the admitted scopes of an insider or an outsider', () => {
    expect(renderPolicyOf(request({ accessMode: 'insider', scopes: [] }))).toBe(
      'unrestricted',
    );
    expect(
      renderPolicyOf(request({ accessMode: 'insider', scopes: [scopes] })),
    ).toBe('restricted');
    // A share link signed by a scoped insider.
    expect(
      renderPolicyOf(request({ accessMode: 'outsider', scopes: [scopes] })),
    ).toBe('restricted');
    expect(
      renderPolicyOf(request({ accessMode: 'outsider', scopes: [] })),
    ).toBe('unrestricted');
  });

  it('restricts a caller with neither an identity nor a share credential', () => {
    expect(renderPolicyOf(request({}))).toBe('restricted');
  });

  it('honours an export token only from the _internal key', () => {
    const token = issueRenderPolicyToken('restricted', 60_000);
    const internal = identity('machineKey', '_internal');
    expect(
      renderPolicyOf(
        request({
          accessMode: 'insider',
          scopes: [],
          access: {
            entry: 'fileContent',
            class: 'content',
            identity: internal,
          },
          query: { renderPolicy: token },
        }),
      ),
    ).toBe('restricted');
    // Without a token, _internal is an unscoped key.
    expect(
      renderPolicyOf(
        request({
          accessMode: 'insider',
          scopes: [],
          access: {
            entry: 'fileContent',
            class: 'content',
            identity: internal,
          },
          query: {},
        }),
      ),
    ).toBe('unrestricted');
    // Anyone else's token is ignored: their own scopes decide.
    const unrestricted = issueRenderPolicyToken('unrestricted', 60_000);
    for (const other of [
      identity('machineKey', 'build'),
      identity('session', '_internal'),
    ])
      expect(
        renderPolicyOf(
          request({
            accessMode: 'insider',
            scopes: [scopes],
            access: { entry: 'fileContent', class: 'content', identity: other },
            query: { renderPolicy: unrestricted },
          }),
        ),
      ).toBe('restricted');
  });

  it('narrows an unknown export token', () => {
    expect(
      renderPolicyOf(
        request({
          accessMode: 'insider',
          scopes: [],
          access: {
            entry: 'fileContent',
            class: 'content',
            identity: identity('machineKey', '_internal'),
          },
          query: { renderPolicy: 'f'.repeat(64) },
        }),
      ),
    ).toBe('restricted');
  });
});
