/**
 * The identity stamped on an insider's event (Decision 171, 181): the body's
 * `client` copied only in the shape `{ name, version }`, the `participant`
 * found among the insiders without case, and every stamp one the plugin
 * contracts' `identitySchema` accepts.
 */

import { identitySchema } from '@karmaniverous/jeeves-server-claude/contracts';
import { values } from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
import { describe, expect, it } from 'vitest';

import type { ResolvedInsider } from '../config/types.js';
import { eventIdentity } from './eventIdentity.js';

/** An insider of the fixtures. */
const insider = (email: string): ResolvedInsider => ({
  email,
  seed: `${email}-seed`,
  scopes: null,
  keyCreatedAt: null,
});
const INSIDERS = [insider(values.INSIDER), insider(values.PARTICIPANT)];

describe('eventIdentity', () => {
  it.each([
    ['the plugin', values.PLUGIN_CLIENT, values.PLUGIN_CLIENT],
    [
      'any name and version',
      { name: 'my-tool', version: '' },
      { name: 'my-tool', version: '' },
    ],
    ['no client', undefined, undefined],
    ['an extra key', { ...values.PLUGIN_CLIENT, extra: 1 }, undefined],
    ['a version that is no string', { name: 'x', version: 1 }, undefined],
    ['a string', 'jeeves', undefined],
  ])('copies the client of %s only in its shape', (_case, client, copied) => {
    const identity = eventIdentity(
      INSIDERS,
      { client },
      values.INSIDER,
      'mcpKey',
    );
    expect(identity).toEqual({
      insider: values.INSIDER,
      via: 'mcpKey',
      ...(copied ? { client: copied } : {}),
    });
    expect(identitySchema.safeParse(identity).success).toBe(true);
  });

  it.each([
    ['as configured', values.PARTICIPANT, values.PARTICIPANT],
    ['without case', values.PARTICIPANT.toUpperCase(), values.PARTICIPANT],
    ['no insider', 'stranger@example.com', undefined],
    ['null (no cloud session)', null, undefined],
    ['no string', 7, undefined],
  ])('names the participant %s', (_case, participant, named) => {
    const identity = eventIdentity(
      INSIDERS,
      { participant },
      values.INSIDER,
      'grant',
    );
    expect(identity.participant).toBe(named);
    expect(identity.via).toBe('grant');
    expect(identitySchema.safeParse(identity).success).toBe(true);
  });
});
