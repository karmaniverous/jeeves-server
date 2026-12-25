import { describe, expect, it } from 'vitest';

import { sampleInputs } from '../test/sample.js';
import { GenerateError } from './errors.js';
import { generateInputsSchema, instanceUrl, parseInputs } from './inputs.js';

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
    [undefined, /Set publicUrl/],
    ['', /Set publicUrl/],
    ['not a url', /is not an HTTPS URL/],
    ['http://jeeves.johngalt.id', /is not an HTTPS URL/],
    ['https://jeeves.johngalt.id/?x=1', /has a query or fragment/],
    ['https://jeeves.johngalt.id/#top', /has a query or fragment/],
    ['https://jeeves.johngalt.id/?', /has a query or fragment/],
    ['https://jeeves.johngalt.id/#', /has a query or fragment/],
    ['https://user:pw@jeeves.johngalt.id', /has credentials/],
    ['https://user@jeeves.johngalt.id', /has credentials/],
  ])('refuses %s, saying why', (url, reason) => {
    const run = () => instanceUrl(url);
    expect(run).toThrow(expect.objectContaining({ code: 'NO_PUBLIC_URL' }));
    expect(run).toThrow(reason);
  });
});

describe('parseInputs', () => {
  it('accepts the sample', () => {
    expect(parseInputs(generateInputsSchema, sampleInputs).brandingName).toBe(
      'Jeeves',
    );
  });

  it.each([
    ['a file that is no bytes', { generalSkills: { 'a/SKILL.md': 'x' } }],
    ['an unknown key', { extra: true }],
    ['an empty brandingName', { brandingName: '' }],
    ['a privacy policy that is no URL', { privacyPolicyUrl: 'privacy' }],
  ])('refuses %s, naming it', (_case, change) => {
    const run = () =>
      parseInputs(generateInputsSchema, {
        ...sampleInputs,
        ...change,
      } as never);
    expect(run).toThrow(GenerateError);
    expect(run).toThrow(/Invalid generator inputs/);
  });
});
