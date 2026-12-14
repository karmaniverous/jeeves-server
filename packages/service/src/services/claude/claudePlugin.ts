/**
 * Generates and serves the instance's Claude plugin (spec 3.20 Design 5, Decisions 169, 170, 176, 177): at start and on each config reload it builds both zips with the package's `generate()` unless the input digest is unchanged, writes the build to the cache beside the event queue, and serves the current build (and the previous one's zips for a day); a failed build leaves the last good one served and holds the error for the dashboard. Reads and writes the cache.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import type { ServerResponse } from '@karmaniverous/jeeves-server-core';

import type { RuntimeConfig } from '../../config/types.js';
import { errorText } from '../../util/errorText.js';
import { pruneRecordIds } from '../recordIds.js';
import { buildDigest, configFacts, generateInputs } from './buildInputs.js';
import {
  type Build,
  buildFilePath,
  claudeDirOf,
  MARKETPLACE_FILE,
  previousServed,
  pruneBuilds,
  readBuild,
  readState,
  saveState,
  type StoreState,
  writeBuild,
} from './buildStore.js';
import { claudeFileUrl, marketplaceOf } from './marketplace.js';
import type { Prepared } from './prepare.js';

/** The `claude` object of `GET /status`. */
export type ClaudeStatus = NonNullable<ServerResponse<'status'>['claude']>;

/** What the dashboard says is served: the status plus both zips' URLs. */
export type ClaudeServed = NonNullable<
  ServerResponse<'claudeDashboard'>['served']
>;

/** Where generation reports. */
export interface ClaudeLogger {
  info(message: string): void;
  warn(message: string): void;
}

/** A failed generation, for the dashboard. */
export interface GenerationError {
  /** `GenerateError`'s code, or `WRITE_FAILED`. */
  code: string;
  /** What went wrong. */
  message: string;
  /** When (ISO). */
  at: string;
}

/** The plugin service: one per running server. */
export interface ClaudePlugin {
  /** Generate for this config now, unless its digest is served. */
  regenerate(config: RuntimeConfig): Promise<void>;
  /** The `claude` status object, while a build is served. */
  status(): ClaudeStatus | undefined;
  /** `marketplace.json`'s bytes, while a build is served. */
  marketplace(): Buffer | undefined;
  /** A served zip's path: the current build's, or the previous one's for a day. */
  zipPath(file: string): string | undefined;
  /** The status with both zips' URLs, while a build is served. */
  served(): ClaudeServed | undefined;
  /** The last generation error, cleared by a good build. */
  lastError(): GenerationError | undefined;
}

/**
 * The code of a generation failure.
 *
 * @param error - What was thrown.
 * @returns `GenerateError`'s code, else `WRITE_FAILED`.
 */
const codeOf = (error: unknown): string =>
  error instanceof Error && error.name === 'GenerateError' && 'code' in error
    ? String(error.code)
    : 'WRITE_FAILED';

/**
 * Starts the plugin service: serves the cache's last good build at once,
 * prunes, then generates for the config.
 *
 * @param options - The config at start, what start prepared, the logger
 *   and the clock.
 * @returns The service, once the first generation has run.
 */
export async function startClaudePlugin(options: {
  config: RuntimeConfig;
  prepared: Prepared;
  logger: ClaudeLogger;
  now?: () => number;
}): Promise<ClaudePlugin> {
  const { prepared, logger } = options;
  const now = options.now ?? Date.now;
  const queuePath = options.config.eventQueuePath;
  const dir = claudeDirOf(queuePath);
  let state: StoreState = {};
  let current: Build | undefined;
  let previous: Build | undefined;
  let error: GenerationError | undefined;
  let queue: Promise<void> = Promise.resolve();

  /** Prune unserved builds and stale record ids; never throws. */
  const prune = () => {
    try {
      state = pruneBuilds(dir, state, now());
      if (!state.previous) previous = undefined;
    } catch (err) {
      logger.warn(`Claude plugin cache prune failed: ${errorText(err)}`);
    }
    try {
      pruneRecordIds(queuePath, now());
    } catch (err) {
      logger.warn(`Record id prune failed: ${errorText(err)}`);
    }
  };

  /** Record a failure; the last good build stays served. */
  const fail = (code: string, message: string) => {
    error = { code, message, at: new Date(now()).toISOString() };
    logger.warn(`Claude plugin not generated (${code}): ${message}`);
  };

  const build = (config: RuntimeConfig) => {
    if (!('start' in prepared)) return;
    const facts = configFacts(config);
    const digest = buildDigest(prepared.start, facts);
    if (current?.digest === digest) {
      error = undefined;
      return;
    }
    try {
      const result = prepared.module.generate(
        generateInputs(prepared.start, facts),
      );
      const served = (p: typeof result.plugin) => ({
        name: p.name,
        version: p.version,
        file: `${p.name}-${p.version}.zip`,
        sha256: p.sha256,
      });
      const next: Build = {
        digest,
        generatedAt: new Date(now()).toISOString(),
        publicUrl: result.instance.publicUrl,
        publicHost: result.instance.publicHost,
        plugin: served(result.plugin),
        skills: served(result.skills),
      };
      const marketplace = marketplaceOf({
        ...next,
        owner: facts.brandingName,
      });
      writeBuild(dir, next, {
        [next.plugin.file]: result.plugin.zip,
        [next.skills.file]: result.skills.zip,
        [MARKETPLACE_FILE]: JSON.stringify(marketplace, null, 2),
      });
      state = current
        ? {
            current: digest,
            previous: current.digest,
            replacedAt: new Date(now()).toISOString(),
          }
        : { current: digest };
      saveState(dir, state);
      previous = current;
      current = next;
      error = undefined;
      logger.info(
        `Claude plugin generated: ${next.plugin.name} ${next.plugin.version}, ${next.skills.name} ${next.skills.version}`,
      );
    } catch (err) {
      fail(codeOf(err), errorText(err));
    }
  };

  // The last good build, served from the start.
  state = readState(dir);
  current = state.current ? readBuild(dir, state.current) : undefined;
  previous = previousServed(state, now())
    ? readBuild(dir, state.previous)
    : undefined;
  if (!current) state = {};
  if ('refusal' in prepared) {
    // Missing or out of range: no plugin at all (Decision 177).
    current = previous = undefined;
    fail(prepared.refusal.reason, prepared.refusal.message);
  } else if ('error' in prepared) fail('NO_INPUTS', prepared.error);
  else if (prepared.workspace)
    logger.info(
      "Claude plugin package is this checkout's own packages/claude: its version ranges are not checked.",
    );

  const regenerate = (config: RuntimeConfig): Promise<void> =>
    (queue = queue.then(() => {
      build(config);
      prune();
    }));
  await regenerate(options.config);

  const servedBuilds = () =>
    [current, previousServed(state, now()) ? previous : undefined].filter(
      (b): b is Build => b !== undefined,
    );

  const statusOf = (b: Build): ClaudeStatus => ({
    publicHost: b.publicHost,
    marketplaceUrl: claudeFileUrl(b.publicUrl, MARKETPLACE_FILE),
    plugin: { name: b.plugin.name, version: b.plugin.version },
    skills: { name: b.skills.name, version: b.skills.version },
  });

  return {
    regenerate,
    status: () => current && statusOf(current),
    marketplace: () =>
      current && fs.readFileSync(buildFilePath(dir, current, MARKETPLACE_FILE)),
    zipPath: (file) => {
      const owner = servedBuilds().find(
        (b) => b.plugin.file === file || b.skills.file === file,
      );
      return owner && buildFilePath(dir, owner, file);
    },
    served: () =>
      current && {
        ...statusOf(current),
        pluginUrl: claudeFileUrl(current.publicUrl, current.plugin.file),
        skillsUrl: claudeFileUrl(current.publicUrl, current.skills.file),
      },
    lastError: () => error,
  };
}

let running: ClaudePlugin | undefined;

/**
 * The running plugin service, once started.
 *
 * @returns It, or undefined before start (and in apps that don't start it).
 */
export const claudePlugin = (): ClaudePlugin | undefined => running;

/**
 * Set the running plugin service (the server at start; tests).
 *
 * @param plugin - The service, or undefined to clear it.
 */
export function setClaudePlugin(plugin: ClaudePlugin | undefined): void {
  running = plugin;
}
