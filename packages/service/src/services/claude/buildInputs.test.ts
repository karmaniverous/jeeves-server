/**
 * A build's inputs (Decision 184): the generic description without `claude.description`, the config facts, and digests that follow every input and nothing else (file order, other config).
 */

import { DEFAULT_BRANDING } from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import type { RuntimeConfig } from '../../config/types.js';
import {
  buildDigest,
  configFacts,
  generateInputs,
  genericDescription,
  startDigest,
} from './buildInputs.js';

const bytes = (text: string) => new TextEncoder().encode(text);
const trees = {
  packageVersion: '0.1.0',
  packageFiles: { 'a.md': bytes('a'), 'b.md': bytes('b') },
  generalSkills: { 'jeeves-x/SKILL.md': bytes('x') },
};
const start = { ...trees, digest: startDigest(trees) };
const config = (over: Partial<RuntimeConfig> = {}) =>
  ({
    publicUrl: 'https://jeeves.example.com',
    branding: { name: 'Acme' },
    ...over,
  }) as RuntimeConfig;

describe('genericDescription', () => {
  it('names the instance by name and host, or by name alone', () => {
    expect(
      genericDescription({
        branding: { name: 'Acme' },
        publicUrl: 'https://jeeves.example.com:8443/',
      }),
    ).toBe(
      "Acme (jeeves.example.com): the organisation's shared context. Search it before deciding; server_search_facets shows what it holds.",
    );
    expect(genericDescription({ branding: { name: 'Acme' } })).toMatch(
      /^Acme: the organisation/,
    );
  });
});

describe('configFacts', () => {
  it('takes the generic line without a description, and the default name', () => {
    expect(configFacts(config({ branding: undefined }))).toEqual({
      publicUrl: 'https://jeeves.example.com',
      brandingName: DEFAULT_BRANDING.name,
      description: genericDescription({
        publicUrl: 'https://jeeves.example.com',
      }),
    });
  });

  it('takes the claude block when set', () => {
    expect(
      configFacts(
        config({
          publicUrl: undefined,
          claude: {
            description: 'What it holds.',
            privacyPolicyUrl: 'https://example.com/privacy',
          },
        }),
      ),
    ).toEqual({
      brandingName: 'Acme',
      description: 'What it holds.',
      privacyPolicyUrl: 'https://example.com/privacy',
    });
  });
});

describe('digests', () => {
  const facts = configFacts(config());

  it('ignore the order of files', () => {
    expect(
      startDigest({
        ...trees,
        packageFiles: { 'b.md': bytes('b'), 'a.md': bytes('a') },
      }),
    ).toBe(start.digest);
  });

  it.each([
    [
      'a package file',
      { packageFiles: { ...trees.packageFiles, 'a.md': bytes('A') } },
    ],
    ['a general skill', { generalSkills: { 'jeeves-x/SKILL.md': bytes('X') } }],
    ['the version', { packageVersion: '0.1.1' }],
    [
      // b.md still sorts between a.md and jeeves-x/: only its tree differs.
      'a file moved between trees',
      {
        packageFiles: { 'a.md': bytes('a') },
        generalSkills: { ...trees.generalSkills, 'b.md': bytes('b') },
      },
    ],
  ])('follow %s', (_name, change) => {
    expect(startDigest({ ...trees, ...change })).not.toBe(start.digest);
  });

  it('follow every config fact and nothing else', () => {
    const digest = buildDigest(start, facts);
    expect(buildDigest(start, configFacts(config({ port: 9 })))).toBe(digest);
    for (const over of [
      { publicUrl: 'https://other.example.com' },
      { branding: { name: 'Other' } },
      { claude: { description: 'x' } },
      { claude: { privacyPolicyUrl: 'https://example.com/p' } },
    ] as Partial<RuntimeConfig>[])
      expect(buildDigest(start, configFacts(config(over)))).not.toBe(digest);
  });

  it('follow what the server can do, so an upgraded server builds anew', () => {
    expect(buildDigest(start, facts, {})).not.toBe(buildDigest(start, facts));
  });

  it('feed generate() the trees and facts, not the digest', () => {
    expect(generateInputs(start, facts)).toEqual({ ...trees, ...facts });
  });
});
