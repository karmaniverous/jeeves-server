/**
 * `sharing`'s body: which of `session` and `project` a call must name, by what it sets. (The service's tests hold every schema of these entries to the Claude plugin's contracts.)
 */

import { describe, expect, it } from 'vitest';

import { sharingBodySchema } from './transcriptSchemas.js';

/** The fields the schema complains about. */
const complaints = (body: unknown): string[] =>
  (sharingBodySchema.safeParse(body).error?.issues ?? []).map((issue) =>
    issue.path.join('.'),
  );

const off = (level: string) => ({ level, sharing: 'off' });

describe('sharing body', () => {
  it.each([
    ['a check of a session', { session: 's' }],
    ['a session', { session: 's', set: off('session') }],
    ['a project without a session', { project: 'p', set: off('project') }],
    ['the person without a session', { set: off('person') }],
  ])('takes %s', (_name, body) => {
    expect(complaints(body)).toEqual([]);
  });

  it.each([
    ['a check without a session', {}, 'session'],
    ['a project alone', { project: 'p' }, 'session'],
    ['a session unnamed', { set: off('session') }, 'session'],
    ['a project unnamed', { session: 's', set: off('project') }, 'project'],
  ])('refuses %s', (_name, body, field) => {
    expect(complaints(body)).toEqual([field]);
  });
});
