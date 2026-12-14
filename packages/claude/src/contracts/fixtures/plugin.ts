/**
 * Fixtures for what an instance serves and writes into its plugin: the instance file, the `claude` status object and the marketplace, valid and invalid.
 *
 * @packageDocumentation
 */

import type { ClaudeStatus, InstanceFile, Marketplace } from '../index.js';
import { PLUGIN, PUBLIC_HOST, PUBLIC_URL } from './values.js';

const instance = {
  v: 1,
  plugin: PLUGIN,
  publicUrl: PUBLIC_URL,
  publicHost: PUBLIC_HOST,
  displayName: `Jeeves (${PUBLIC_HOST})`,
  serverRange: '>=3.20.0-0 <4.0.0',
  description:
    "Jeeves (jeeves.johngalt.id): the organisation's shared context. Search it before deciding; server_search_facets shows what it holds.",
} satisfies InstanceFile;

/** Instance files. */
export const instanceFile = {
  valid: { instance },
  invalid: {
    unknownVersion: { ...instance, v: 2 },
    trailingSlash: { ...instance, publicUrl: `${PUBLIC_URL}/` },
    httpUrl: { ...instance, publicUrl: 'http://jeeves.johngalt.id' },
    queryUrl: { ...instance, publicUrl: `${PUBLIC_URL}?x=1` },
    fragmentUrl: { ...instance, publicUrl: `${PUBLIC_URL}#top` },
    skillsAsPlugin: { ...instance, plugin: 'jeeves-skills' },
    badPluginName: { ...instance, plugin: 'claude-johngalt-id' },
    longDescription: { ...instance, description: 'x'.repeat(601) },
  },
};

const status = {
  publicHost: PUBLIC_HOST,
  marketplaceUrl: `${PUBLIC_URL}/claude/marketplace.json`,
  plugin: { name: PLUGIN, version: '0.1.0+1a2b3c4d' },
  skills: { name: 'jeeves-skills', version: '0.1.0+5e6f7a8b' },
} satisfies ClaudeStatus;

/** `claude` status objects. */
export const claudeStatus = {
  valid: { status },
  invalid: {
    wrongSkillsName: {
      ...status,
      skills: { name: 'jeeves-other', version: '0.1.0' },
    },
    missingPlugin: { ...status, plugin: undefined },
    skillsAsPlugin: { ...status, plugin: status.skills },
  },
};

const PLUGIN_SHA = 'a'.repeat(64);
const SKILLS_SHA = 'b'.repeat(64);

const marketplace = {
  name: PLUGIN,
  description: `Jeeves plugins served by ${PUBLIC_HOST}`,
  owner: { name: 'Jeeves' },
  plugins: [
    {
      name: PLUGIN,
      source: {
        source: 'archive',
        url: `${PUBLIC_URL}/claude/${PLUGIN}-0.1.0+1a2b3c4d.zip`,
        sha256: PLUGIN_SHA,
      },
    },
    {
      name: 'jeeves-skills',
      source: {
        source: 'archive',
        url: `${PUBLIC_URL}/claude/jeeves-skills-0.1.0+5e6f7a8b.zip`,
        sha256: SKILLS_SHA,
      },
    },
  ],
} satisfies Marketplace;

const [pluginEntry, skillsEntry] = marketplace.plugins;

/** Marketplaces. */
export const marketplaceFile = {
  valid: { marketplace },
  invalid: {
    entryWithVersion: {
      ...marketplace,
      plugins: [{ ...pluginEntry, version: '0.1.0' }, skillsEntry],
    },
    httpArchive: {
      ...marketplace,
      plugins: [
        {
          ...pluginEntry,
          source: { ...pluginEntry.source, url: 'http://example.com/a.zip' },
        },
        skillsEntry,
      ],
    },
    shortSha: {
      ...marketplace,
      plugins: [
        { ...pluginEntry, source: { ...pluginEntry.source, sha256: 'abc' } },
        skillsEntry,
      ],
    },
    upperCaseSha: {
      ...marketplace,
      plugins: [
        {
          ...pluginEntry,
          source: { ...pluginEntry.source, sha256: 'A'.repeat(64) },
        },
        skillsEntry,
      ],
    },
    nameMismatch: { ...marketplace, name: 'jeeves-other-host' },
    namedSkills: {
      ...marketplace,
      name: 'jeeves-skills',
      plugins: [skillsEntry, skillsEntry],
    },
    skillsMissing: { ...marketplace, plugins: [pluginEntry, pluginEntry] },
  },
};
