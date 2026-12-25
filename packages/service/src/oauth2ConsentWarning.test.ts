// @vitest-environment node
/**
 * The approval page through the real app (3.22 Design 8, Decision 222): an insider without scopes is told that even a read-only app can read the server's secrets; an insider with scopes is told nothing about it.
 */

import { expect, it } from 'vitest';

import {
  authorizeQuery,
  pkcePair,
  sessionOf,
  useOAuthWire,
} from './testing/oauth2Client.js';

const fx = useOAuthWire();

/** The approval page as an insider sees it. */
const pageFor = async (role: 'admin' | 'scoped') => {
  const held = await fx.client.authorize(authorizeQuery(pkcePair().challenge));
  const page = await fx.client.continueTo(
    String(held.headers.location),
    sessionOf(role),
  );
  expect(page.body).toContain('Connect Test client?');
  return page.body;
};

it("warns only an insider without scopes about the server's secrets", async () => {
  const warning = 'even a read-only app can read this server';
  expect(await pageFor('admin')).toContain(warning);
  expect(await pageFor('scoped')).not.toContain(warning);
});
