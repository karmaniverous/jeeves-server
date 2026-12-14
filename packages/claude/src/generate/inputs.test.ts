import { describe, expect, it } from 'vitest';

import { sampleInputs } from '../test/sample.js';
import { GenerateError } from './errors.js';
import { instanceUrl, parseInputs } from './inputs.js';

describe('instanceUrl', () => {
  it.each([
    ['https://jeeves.johngalt.id', 'https://jeeves.johngalt.id'],
    ['https://jeeves.johngalt.id/', 'https://jeeves.johngalt.id'],
    ['https://Jeeves.Johngalt.ID/base/', 'https://jeeves.johngalt.id/base'],
  ])('%s is %s', (url, expected) => {
    expect(instanceUrl(url)).toEqual({
      publicUrl: expected,
      publicHost: 'jeeves.johngalt.id',
    });
  });

  it.each([
    undefined,
    '',
    'not a url',
    'http://jeeves.johngalt.id',
    'https://jeeves.johngalt.id/?x=1',
    'https://jeeves.johngalt.id/#top',
    'https://jeeves.johngalt.id/?',
    'https://jeeves.johngalt.id/#',
    'https://user:pw@jeeves.johngalt.id',
    'https://user@jeeves.johngalt.id',
  ])('refuses %s', (url) => {
    expect(() => instanceUrl(url)).toThrow(
      expect.objectContaining({ code: 'NO_PUBLIC_URL' }),
    );
  });
});

describe('parseInputs', () => {
  it('accepts the sample', () => {
    expect(parseInputs(sampleInputs).brandingName).toBe('Jeeves');
  });

  it.each([
    ['a file that is no bytes', { generalSkills: { 'a/SKILL.md': 'x' } }],
    ['an unknown key', { extra: true }],
    ['an empty brandingName', { brandingName: '' }],
    ['a privacy policy that is no URL', { privacyPolicyUrl: 'privacy' }],
  ])('refuses %s, naming it', (_case, change) => {
    const run = () => parseInputs({ ...sampleInputs, ...change } as never);
    expect(run).toThrow(GenerateError);
    expect(run).toThrow(/Invalid generate\(\) inputs/);
  });
});
