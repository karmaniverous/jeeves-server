/**
 * Fixtures for the instance files a generator writes into a plugin for its hooks: the instance's plugin's and `jeeves-admin`'s, valid and invalid.
 *
 * @packageDocumentation
 */

import type { AdminInstanceFile, InstanceFile } from '../index.js';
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
    /** From a server that has `server_sharing`. */
    withSharing: {
      ...instance,
      /** The hooks may ask. */
      sharing: true,
    } satisfies InstanceFile,
  },
  /** Files the schema refuses, each for one reason. */
  invalid: {
    /** A server without the tool leaves the field out. */
    sharingFalse: {
      ...instance,
      /** Never written. */
      sharing: false,
    },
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
      tools: {
        /** A plain version. */
        version: '0.13.0',
        /** Its package file, in the plugin's `tools/`. */
        file: 'jeeves-tools-0.13.0.tgz',
      },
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
      /** The rest is valid. */
      tools: {
        /** A plain version. */
        version: '0.13.0',
        /** A path out of the plugin's `tools/`. */
        file: '../jeeves-tools-0.13.0.tgz',
      },
    },
  },
};
