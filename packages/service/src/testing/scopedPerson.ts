/**
 * The wire app with one insider, whose own allow and deny lists a test sets, written shortly: `public/** read`. For the tests of levels in scopes. Test support.
 *
 * @packageDocumentation
 */

import { afterAll, beforeAll, beforeEach } from 'vitest';

import { createSessionCookie } from '../auth/session.js';
import { startWireApp, type WireApp } from '../test/wire/wireApp.js';
import { WIRE_SESSION_SECRET } from '../test/wire/wireFixture.js';
import { patchConfig } from './grantWire.js';

/** Entries as `<path from the content root> <level>`, or a path alone. */
export type Rules = readonly string[];

const EMAIL = 'ann@places.test';

/** The insider's seed, for their share links and for their MCP key. */
export const PERSON_SEED = 'places-seed';

/** The app: set by {@link useScopedPerson}'s hooks. */
export let wire: WireApp;

/** Register the hooks that start the app once and reset it for each test. */
export function useScopedPerson(): void {
  beforeAll(async () => {
    wire = await startWireApp();
  });
  afterAll(async () => {
    await wire.close();
  });
  beforeEach(() => {
    wire.reset();
  });
}

/**
 * Entries as the config has them.
 *
 * @param rules - The entries; one that starts with `/` is no content path.
 * @returns A path, or a path and its level, for each.
 */
export const entriesOf = (rules: Rules) =>
  rules.map((rule) => {
    const [name, ...level] = rule.split(' ');
    const at = name.startsWith('/') ? name : `${wire.rootUrl}/${name}`;
    return level.length === 0 ? at : { path: at, level: level[0] };
  });

/**
 * Give the insider these lists, in their own entry.
 *
 * @param allow - The allow list.
 * @param deny - The deny list.
 */
export const scopeTo = (allow: Rules, deny: Rules = []): void => {
  patchConfig({
    insiders: {
      [EMAIL]: {
        seed: PERSON_SEED,
        mcpSeed: PERSON_SEED,
        allow: entriesOf(allow),
        deny: entriesOf(deny),
      },
    },
  });
};

/** The headers of the insider's session. */
export const personSession = {
  cookie: `jeeves_session=${createSessionCookie(EMAIL, WIRE_SESSION_SECRET)}`,
};

/** POST as the insider. */
export const post = (url: string, payload: object) =>
  wire.app.inject({ method: 'POST', url, headers: personSession, payload });

/** GET as the insider, or with other headers. */
export const get = (
  url: string,
  headers: Record<string, string> = personSession,
) => wire.app.inject({ url, headers });
