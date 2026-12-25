/**
 * The jeeves-server CLI program: jeeves' standard service CLI for the server descriptor, with `status`, `config` and `config apply` calling the server through `SERVER_CATALOG` (Decision 86). The key keeps 3.16's sources: `--key`, `JEEVES_SERVER_KEY`, then the insider key of the plugin's seed in the server config file given by `-c, --config` (its consumer slice, else `keys._plugin`); a 401 or 403 prints where to set it. `config validate` also warns of the deprecated settings a valid file still holds. Reads that file; no other I/O until parsed.
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';

import { Option } from '@commander-js/extra-typings';
import { createServiceCli } from '@karmaniverous/jeeves';
import {
  computeInsiderKey,
  isKeySeed,
  SERVER_CATALOG,
} from '@karmaniverous/jeeves-server-core';

import { serverDescriptor } from '../descriptor.js';
import { warnDeprecatedSettings } from './deprecatedSettings.js';

/** Environment variable holding the CLI's key. */
export const KEY_ENV_VAR = 'JEEVES_SERVER_KEY';

/** The consumer id of the OpenClaw plugin's slice (Decision 85). */
export const PLUGIN_CONSUMER_ID = 'jeeves-server-openclaw';

/** Where the CLI reads its key from (named in the 401/403 hint). */
const KEY_SOURCES = `--key <key>, the ${KEY_ENV_VAR} environment variable, or the plugin's key in the server config file given by -c, --config`;

/** The program, as far as the CLI and its tests use it. */
export interface ServerCli {
  /** Parse `process.argv` and run the command. */
  parse(): void;
  /** Parse user arguments and run the command to completion. */
  parseAsync(argv: string[], options: { from: 'user' }): Promise<unknown>;
}

/** A key seed (core's rule), else `undefined`. */
const nonBlank = (value: unknown): string | undefined =>
  isKeySeed(value) ? value : undefined;

/**
 * The plugin's key seed in a server config file: the consumer slice's
 * `key` (`consumers.jeeves-server-openclaw.key`), else `keys._plugin`.
 *
 * @param file - The server config file.
 * @returns The seed, or `undefined` when the file names neither.
 * @throws With a one-line message when the file can't be read or isn't JSON.
 */
export function pluginSeedIn(file: string): string | undefined {
  let config: unknown;
  try {
    config = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(
      `cannot read the plugin's key from ${file} (${error instanceof Error ? error.message : String(error)})`,
      { cause: error },
    );
  }
  const { consumers, keys } = (config ?? {}) as {
    consumers?: Record<string, { key?: unknown } | undefined>;
    keys?: Record<string, unknown>;
  };
  const slice = nonBlank(consumers?.[PLUGIN_CONSUMER_ID]?.key);
  if (slice !== undefined) return slice;
  const entry = keys?._plugin;
  return nonBlank(
    typeof entry === 'object' && entry !== null
      ? (entry as { key?: unknown }).key
      : entry,
  );
}

/**
 * The hint printed after a 401 or 403. Never contains the key.
 *
 * @param keySent - Whether the request carried a key.
 * @returns Guidance on supplying (or checking) the key.
 */
export function keyHint(keySent: boolean): string {
  return keySent
    ? `The server refused the key; config needs an unscoped (admin) key. Check ${KEY_SOURCES}.`
    : `The server requires an admin key. Provide it via ${KEY_SOURCES}.`;
}

/**
 * Create the jeeves-server CLI program.
 *
 * @returns The program, ready to parse.
 */
export function createServerCli(): ServerCli {
  const program = createServiceCli(serverDescriptor, {
    catalog: SERVER_CATALOG,
    apiKey: {
      flags: '--key <key>',
      envVar: KEY_ENV_VAR,
      options: [
        new Option(
          '-c, --config <path>',
          `Server config file: send the insider key of its consumers.${PLUGIN_CONSUMER_ID}.key, else keys._plugin`,
        ),
      ],
      resolve: (opts) => {
        const file = nonBlank(opts.config);
        const seed = file === undefined ? undefined : pluginSeedIn(file);
        return seed === undefined ? undefined : computeInsiderKey(seed);
      },
      hint: (_status, { keySent }) => keyHint(keySent),
    },
  });
  // jeeves' command has no place for warnings: add them after its verdict.
  const validate = program.commands
    .find((command) => command.name() === 'config')
    ?.commands.find((command) => command.name() === 'validate');
  if (!validate) throw new Error("jeeves' CLI has no config validate command");
  validate.hook('postAction', (command) => {
    warnDeprecatedSettings((command.opts() as { config: string }).config);
  });
  return program;
}
