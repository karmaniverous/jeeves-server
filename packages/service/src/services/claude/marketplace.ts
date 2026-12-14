/**
 * The `marketplace.json` an instance serves (Claude plugin spec §4.2, §4.13; spec 3.20 Design 5): named after the instance's plugin, listing it and `jeeves-skills`, each with a version-named `archive` URL under `<publicUrl>/claude/` and its `sha256`, and no `version`. Pure.
 *
 * @packageDocumentation
 */

import type { Marketplace } from '@karmaniverous/jeeves-server-claude/contracts';

import type { Served } from './buildStore.js';

/** The route prefix of the plugin files. */
export const CLAUDE_ROUTE_PREFIX = '/claude';

/**
 * A served file's URL.
 *
 * @param publicUrl - The instance's URL, without a trailing slash.
 * @param file - The file's name.
 * @returns `<publicUrl>/claude/<file>`.
 */
export const claudeFileUrl = (publicUrl: string, file: string): string =>
  `${publicUrl}${CLAUDE_ROUTE_PREFIX}/${file}`;

/**
 * The marketplace for a build.
 *
 * @param build - The instance's URL and host, its name, and both plugins.
 * @returns The marketplace.
 */
export function marketplaceOf(build: {
  publicUrl: string;
  publicHost: string;
  owner: string;
  plugin: Served;
  skills: Served;
}): Marketplace {
  const entry = (served: Served) => ({
    name: served.name,
    source: {
      source: 'archive' as const,
      url: claudeFileUrl(build.publicUrl, served.file),
      sha256: served.sha256,
    },
  });
  return {
    name: build.plugin.name,
    description: `Jeeves plugins served by ${build.publicHost}`,
    owner: { name: build.owner },
    plugins: [entry(build.plugin), entry(build.skills)],
  };
}
