/**
 * Fixtures for what an instance serves and writes into its plugin: the instance files, the `claude` status object and the marketplace, valid and invalid.
 *
 * @packageDocumentation
 */

import type {
  AdminInstanceFile,
  ClaudeStatus,
  InstanceFile,
  Marketplace,
} from '../index.js';
import { PLUGIN, PUBLIC_HOST, PUBLIC_URL } from './values.js';

const instance = {
  /** The current version. */
  v: 1,
  /** The instance's own plugin. */
  plugin: PLUGIN,
  /** HTTPS with nothing after the host. */
  publicUrl: PUBLIC_URL,
  /** The host of `publicUrl`. */
  publicHost: PUBLIC_HOST,
  /** The branding name, then the host in brackets. */
  displayName: `Jeeves (${PUBLIC_HOST})`,
  /** Prereleases of 3.20.0 count too, hence the `-0`. */
  serverRange: '>=3.20.0-0 <4.0.0',
  /** Within the 600 characters allowed. */
  description:
    "Jeeves (jeeves.johngalt.id): the organisation's shared context. Search it before deciding; server_search_facets shows what it holds.",
} satisfies InstanceFile;

/** Instance files. */
export const instanceFile = {
  /** Files the schema accepts. */
  valid: {
    /** A complete file. */
    instance,
  },
  /** Files the schema refuses, each for one reason. */
  invalid: {
    /** A later version, which this schema can't read. */
    unknownVersion: {
      ...instance,
      /** The next version. */
      v: 2,
    },
    /** Hooks append paths, so a slash would be doubled. */
    trailingSlash: {
      ...instance,
      /** The valid URL with a slash added. */
      publicUrl: `${PUBLIC_URL}/`,
    },
    /** Keys would travel unencrypted. */
    httpUrl: {
      ...instance,
      /** The valid host over plain HTTP. */
      publicUrl: 'http://jeeves.johngalt.id',
    },
    /** An appended path would land in the query. */
    queryUrl: {
      ...instance,
      /** The valid URL with a query added. */
      publicUrl: `${PUBLIC_URL}?x=1`,
    },
    /** An appended path would land in the fragment. */
    fragmentUrl: {
      ...instance,
      /** The valid URL with a fragment added. */
      publicUrl: `${PUBLIC_URL}#top`,
    },
    /** That name belongs to the plugin every instance shares. */
    skillsAsPlugin: {
      ...instance,
      /** A valid plugin name, but not an instance's. */
      plugin: 'jeeves-skills',
    },
    /** Every plugin's name starts with `jeeves-`. */
    badPluginName: {
      ...instance,
      /** The wrong prefix. */
      plugin: 'claude-johngalt-id',
    },
    /** The description is over its limit. */
    longDescription: {
      ...instance,
      /** One character over the 600 allowed. */
      description: 'x'.repeat(601),
    },
  },
};

const adminInstance = {
  /** The current version. */
  v: 1,
  /** The same from every instance. */
  plugin: 'jeeves-admin',
  /** HTTPS with nothing after the host. */
  publicUrl: PUBLIC_URL,
  /** The host of `publicUrl`. */
  publicHost: PUBLIC_HOST,
  /** The branding name, then the host in brackets. */
  displayName: `Jeeves (${PUBLIC_HOST})`,
  /** The jeeves-tools the plugin carries. */
  tools: {
    /** Its version, without a hash. */
    version: '0.13.0',
    /** Its package file, in the plugin's `tools/`. */
    file: 'jeeves-tools-0.13.0.tgz',
    /** From its `package.json`. */
    policyVersion: 1,
  },
} satisfies AdminInstanceFile;

/** `jeeves-admin`'s instance files. */
export const adminInstanceFile = {
  /** Files the schema accepts. */
  valid: {
    /** A complete file. */
    adminInstance,
    /** A jeeves-tools whose package says no policy version. */
    withoutPolicyVersion: {
      ...adminInstance,
      /** Only what every package says. */
      tools: { version: '0.13.0', file: 'jeeves-tools-0.13.0.tgz' },
    },
  },
  /** Files the schema refuses, each for one reason. */
  invalid: {
    /** A later version, which this schema can't read. */
    unknownVersion: {
      ...adminInstance,
      /** The next version. */
      v: 2,
    },
    /** The plugin has one name everywhere. */
    otherPlugin: {
      ...adminInstance,
      /** An instance's own plugin. */
      plugin: PLUGIN,
    },
    /** The start hook would install a file outside the plugin. */
    fileOutside: {
      ...adminInstance,
      /** A path, not a name. */
      tools: { version: '0.13.0', file: '../jeeves-tools-0.13.0.tgz' },
    },
  },
};

const status = {
  /** The instance's host. */
  publicHost: PUBLIC_HOST,
  /** What a user adds to Claude Code. */
  marketplaceUrl: `${PUBLIC_URL}/claude/marketplace.json`,
  /** The instance's own plugin. */
  plugin: {
    /** Named after the instance. */
    name: PLUGIN,
    /** The package version, then the build's hash. */
    version: '0.1.0+1a2b3c4d',
  },
  /** The plugin every instance shares. */
  skills: {
    /** The same on every instance. */
    name: 'jeeves-skills',
    /** The same package version, with this plugin's own hash. */
    version: '0.1.0+5e6f7a8b',
  },
} satisfies ClaudeStatus;

/** `claude` status objects. */
export const claudeStatus = {
  /** Objects the schema accepts. */
  valid: {
    /** Both plugins served. */
    status,
    /** An instance that offers `jeeves-admin` too. */
    withAdmin: {
      ...status,
      /** Beside the other two. */
      admin: {
        /** The same on every instance. */
        name: 'jeeves-admin',
        /** jeeves-tools' version, then the build's hash. */
        version: '0.13.0+9a8b7c6d',
        /** The jeeves-tools it carries. */
        tools: {
          /** Without the hash. */
          version: '0.13.0',
          /** From its `package.json`. */
          policyVersion: 1,
        },
      },
    } satisfies ClaudeStatus,
  },
  /** Objects the schema refuses, each for one reason. */
  invalid: {
    /** The second plugin must be `jeeves-skills`. */
    wrongSkillsName: {
      ...status,
      /** Another plugin in its place. */
      skills: {
        /** A valid plugin name, but the wrong one. */
        name: 'jeeves-other',
        /** Any text is a valid version, so only the name is wrong. */
        version: '0.1.0',
      },
    },
    /** An instance never serves the skills plugin alone. */
    missingPlugin: {
      ...status,
      /** Taken out. */
      plugin: undefined,
    },
    /** The two plugins can't be the same one. */
    skillsAsPlugin: {
      ...status,
      /** The skills plugin in the instance plugin's place. */
      plugin: status.skills,
    },
    /** `jeeves-admin` always says which jeeves-tools it carries. */
    adminWithoutTools: {
      ...status,
      /** A name and version alone. */
      admin: {
        /** The right name. */
        name: 'jeeves-admin',
        /** A valid version. */
        version: '0.13.0+9a8b7c6d',
      },
    },
    /** That name belongs to the plugin that carries jeeves-tools. */
    adminAsPlugin: {
      ...status,
      /** `jeeves-admin` in the instance plugin's place. */
      plugin: {
        /** A valid plugin name, but not an instance's. */
        name: 'jeeves-admin',
        /** A valid version. */
        version: '0.1.0+1a2b3c4d',
      },
    },
  },
};

const PLUGIN_SHA = 'a'.repeat(64);
const SKILLS_SHA = 'b'.repeat(64);

const marketplace = {
  /** The same as the instance's plugin. */
  name: PLUGIN,
  /** What a user sees when choosing a marketplace. */
  description: `Jeeves plugins served by ${PUBLIC_HOST}`,
  /** Who publishes it. */
  owner: {
    /** A display name. */
    name: 'Jeeves',
  },
  /** Always these two, in this order. */
  plugins: [
    {
      /** The instance's plugin comes first. */
      name: PLUGIN,
      /** Where to get it. */
      source: {
        /** The only kind of source an instance serves. */
        source: 'archive',
        /** The version is in the name, so a zip never changes. */
        url: `${PUBLIC_URL}/claude/${PLUGIN}-0.1.0+1a2b3c4d.zip`,
        /** A stand-in with the right shape. */
        sha256: PLUGIN_SHA,
      },
    },
    {
      /** The shared plugin comes second. */
      name: 'jeeves-skills',
      /** Where to get it. */
      source: {
        /** The only kind of source an instance serves. */
        source: 'archive',
        /** The version is in the name, so a zip never changes. */
        url: `${PUBLIC_URL}/claude/jeeves-skills-0.1.0+5e6f7a8b.zip`,
        /** A stand-in with the right shape, unlike the first. */
        sha256: SKILLS_SHA,
      },
    },
  ],
} satisfies Marketplace;

const [pluginEntry, skillsEntry] = marketplace.plugins;

/** Marketplaces. */
export const marketplaceFile = {
  /** Files the schema accepts. */
  valid: {
    /** Both plugins listed. */
    marketplace,
  },
  /** Files the schema refuses, each for one reason. */
  invalid: {
    /** Only `plugin.json` states a version, so the two can't disagree. */
    entryWithVersion: {
      ...marketplace,
      /** The first entry has a version added. */
      plugins: [
        {
          ...pluginEntry,
          /** A key no entry has. */
          version: '0.1.0',
        },
        skillsEntry,
      ],
    },
    /** A zip must come over HTTPS. */
    httpArchive: {
      ...marketplace,
      /** The first entry's zip is on plain HTTP. */
      plugins: [
        {
          ...pluginEntry,
          source: { ...pluginEntry.source, url: 'http://example.com/a.zip' },
        },
        skillsEntry,
      ],
    },
    /** The digest is not a SHA-256. */
    shortSha: {
      ...marketplace,
      /** The first entry's digest is cut short. */
      plugins: [
        { ...pluginEntry, source: { ...pluginEntry.source, sha256: 'abc' } },
        skillsEntry,
      ],
    },
    /** Digests are lower case, so they compare as text. */
    upperCaseSha: {
      ...marketplace,
      /** The first entry's digest is in capitals. */
      plugins: [
        {
          ...pluginEntry,
          source: { ...pluginEntry.source, sha256: 'A'.repeat(64) },
        },
        skillsEntry,
      ],
    },
    /** The marketplace is named after its first plugin. */
    nameMismatch: {
      ...marketplace,
      /** Another instance's name. */
      name: 'jeeves-other-host',
    },
    /** The shared plugin can't name an instance's marketplace. */
    namedSkills: {
      ...marketplace,
      /** A valid plugin name, but not an instance's. */
      name: 'jeeves-skills',
      /** Its first entry matches the name, so only the name's kind is wrong. */
      plugins: [skillsEntry, skillsEntry],
    },
    /** Every marketplace lists `jeeves-skills`. */
    skillsMissing: {
      ...marketplace,
      /** The instance's plugin twice. */
      plugins: [pluginEntry, pluginEntry],
    },
  },
};
