/**
 * Builds and offers `jeeves-admin` and the jeeves-tools package file it carries (spec 3.22 Designs 2, 3 and 6): at start and on each config reload, with the plugin package's `generateAdmin()`, into a cache folder of its own beside the event queue. Without jeeves-tools on the host it does nothing and empties that folder. An error at start offers nothing; one on a later rebuild keeps the last good build. While the instance has no usable `publicUrl`, or a root named `jeeves-tools`, nothing is offered. Who may have the files is `auth/toolsAccess.ts`. Reads and writes the cache.
 *
 * @packageDocumentation
 */

import { createHash } from 'node:crypto';

import type { ServerResponse } from '@karmaniverous/jeeves-server-core';

import { hasToolsRoot, toolsUrlPath } from '../../auth/toolsAccess.js';
import type { RuntimeConfig } from '../../config/types.js';
import { errorText } from '../../util/errorText.js';
import { getRoots } from '../../util/platform.js';
import { brandingName } from '../mcpInstance.js';
import {
  ADMIN_BUILD,
  type AdminBuild,
  claudeAdminDirOf,
  servedOf,
} from './buildKinds.js';
import type { ClaudeStatus } from './claudePlugin.js';
import {
  type ClaudeLogger,
  codeOf,
  type GenerationError,
} from './generationError.js';
import type { PreparedTools } from './prepareTools.js';
import { ServedBuilds } from './servedBuilds.js';

/** `claude.admin` of `GET /status`. */
export type AdminStatus = NonNullable<ClaudeStatus['admin']>;

/** What the dashboard says is offered: the status and both addresses. */
export type AdminServed = NonNullable<
  NonNullable<ServerResponse<'claudeDashboard'>['admin']>['served']
>;

/** An offered file. */
export interface OfferedFile {
  /** Its versioned name. */
  name: string;
  /** Where it is. */
  path: string;
}

/** The `jeeves-admin` service: one per running server. */
export interface AdminPlugin {
  /** Build for this config now, unless that build is the current one. */
  regenerate(config: RuntimeConfig): Promise<void>;
  /** `claude.admin`, while it is offered. */
  status(): AdminStatus | undefined;
  /** The status with both files' addresses, while it is offered. */
  served(): AdminServed | undefined;
  /**
   * An offered file, by its versioned name (the current build's, or the
   * previous one's for a day) or by the name without a version (the current
   * one's).
   */
  file(name: string): OfferedFile | undefined;
  /** What went wrong last, cleared by a good build. */
  lastError(): GenerationError | undefined;
}

/** The current build's files by their names without a version. */
const LATEST: Record<string, (build: AdminBuild) => string> = {
  'jeeves-admin.zip': (build) => build.plugin.file,
  'jeeves-tools.tgz': (build) => build.tools.file,
};

/** Why nothing is offered while a root has the package's name. */
const TOOLS_ROOT_MESSAGE =
  'A root of this server is named jeeves-tools, so access to its files and access to jeeves-tools would be one scope: rename the root to offer jeeves-tools.';

/**
 * Starts the `jeeves-admin` service.
 *
 * @param options - The config at start, what start found of jeeves-tools,
 *   the logger and the clock.
 * @returns The service, once the first build has run.
 */
export async function startAdminPlugin(options: {
  config: RuntimeConfig;
  prepared: PreparedTools;
  logger: ClaudeLogger;
  now?: () => number;
}): Promise<AdminPlugin> {
  const { prepared, logger } = options;
  const now = options.now ?? Date.now;
  // The last start's build: a link made just before a restart still works.
  const builds = new ServedBuilds(
    claudeAdminDirOf(options.config.eventQueuePath),
    ADMIN_BUILD,
    now,
  );
  /** The config allows an offer (a `publicUrl`, and no root of its name). */
  let allowed = false;
  let error: GenerationError | undefined;
  let queue: Promise<void> = Promise.resolve();

  /** Cache upkeep: a failure is logged, never thrown. */
  const upkeep = (task: () => void) => {
    try {
      task();
    } catch (err) {
      logger.warn(`jeeves-admin cache upkeep failed: ${errorText(err)}`);
    }
  };

  const fail = (code: string, message: string) => {
    error = { code, message, at: new Date(now()).toISOString() };
    logger.warn(`jeeves-admin not built (${code}): ${message}`);
  };

  /** Build for a config, unless it is what the current build was made for. */
  const build = (config: RuntimeConfig, starting: boolean) => {
    if (!('module' in prepared)) return;
    error = undefined;
    allowed = false;
    if (hasToolsRoot(getRoots(config.roots))) {
      fail('TOOLS_ROOT', TOOLS_ROOT_MESSAGE);
      return;
    }
    const facts = {
      ...(config.publicUrl ? { publicUrl: config.publicUrl } : {}),
      brandingName: brandingName(config),
    };
    const digest = createHash('sha256')
      .update(prepared.digest)
      .update(JSON.stringify(facts))
      .digest('hex');
    if (builds.current?.digest === digest) {
      allowed = true;
      return;
    }
    try {
      const { packageFiles, toolsFiles } = prepared;
      const { plugin, tools } = prepared.module.generateAdmin({
        packageFiles,
        toolsFiles,
        ...facts,
      });
      const { tgz, ...toolsRecord } = tools;
      const next: AdminBuild = {
        digest,
        generatedAt: new Date(now()).toISOString(),
        publicUrl: (config.publicUrl ?? '').replace(/\/+$/, ''),
        plugin: servedOf(plugin),
        tools: toolsRecord,
      };
      builds.publish(next, {
        [next.plugin.file]: plugin.zip,
        [next.tools.file]: tgz,
      });
      allowed = true;
      logger.info(
        `jeeves-admin built: ${next.plugin.version}, with jeeves-tools ${next.tools.version} from ${prepared.root}`,
      );
    } catch (err) {
      // No plugin at all without a public URL: the instance's own plugins
      // report that, once.
      const code = codeOf(err);
      if (code === 'NO_PUBLIC_URL') return;
      // At start nothing is offered; later the last good build stays.
      if (starting)
        upkeep(() => {
          builds.clear();
        });
      allowed = true;
      fail(code, `${errorText(err)} (jeeves-tools in ${prepared.root})`);
    }
  };

  const run = (config: RuntimeConfig, starting: boolean): Promise<void> =>
    (queue = queue.then(() => {
      build(config, starting);
      upkeep(() => {
        builds.prune();
      });
    }));

  if ('problem' in prepared)
    fail(prepared.problem.code, prepared.problem.message);
  if ('module' in prepared) await run(options.config, true);
  else
    upkeep(() => {
      builds.clear();
    });

  const offered = () => (allowed ? builds.current : undefined);
  const statusOf = ({ plugin, tools }: AdminBuild): AdminStatus => ({
    name: plugin.name,
    version: plugin.version,
    tools: {
      version: tools.version,
      ...(tools.policyVersion === undefined
        ? {}
        : { policyVersion: tools.policyVersion }),
    },
  });

  return {
    regenerate: (config) =>
      'module' in prepared ? run(config, false) : Promise.resolve(),
    status: () => {
      const current = offered();
      return current && statusOf(current);
    },
    served: () => {
      const current = offered();
      const url = (file: string) =>
        `${String(current?.publicUrl)}${toolsUrlPath(file)}`;
      return (
        current && {
          ...statusOf(current),
          pluginUrl: url(current.plugin.file),
          toolsUrl: url(current.tools.file),
        }
      );
    },
    file: (asked) => {
      const current = offered();
      if (!current) return undefined;
      const name = Object.hasOwn(LATEST, asked)
        ? LATEST[asked](current)
        : asked;
      const path = builds.filePath(name);
      return path === undefined ? undefined : { name, path };
    },
    lastError: () => error,
  };
}

let running: AdminPlugin | undefined;

/**
 * The running `jeeves-admin` service, once started.
 *
 * @returns It, or undefined before start (and in apps that don't start it).
 */
export const adminPlugin = (): AdminPlugin | undefined => running;

/**
 * Set the running `jeeves-admin` service (the server at start; tests).
 *
 * @param plugin - The service, or undefined to clear it.
 */
export function setAdminPlugin(plugin: AdminPlugin | undefined): void {
  running = plugin;
}
