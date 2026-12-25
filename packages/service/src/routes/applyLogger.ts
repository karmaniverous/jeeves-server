/**
 * The logger `POST /config/apply` hands to jeeves' handler: a config file that isn't JSON is logged by its line, never with the `SyntaxError`, which quotes the text around it (it may be a secret). Reads the config file when that happens.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import type { HandlerLogger } from '@karmaniverous/jeeves';

import { ConfigFileError, jsonProblem } from '../config/configFileError.js';

/**
 * Wrap a logger.
 *
 * @param logger - The request's logger.
 * @param configPath - The config file the apply reads, its lock held.
 * @returns The logger to pass on.
 */
export function applyLogger(
  logger: HandlerLogger,
  configPath: string,
): HandlerLogger {
  return {
    error: (details, message) => {
      const { err } = details as { err?: unknown };
      if (!(err instanceof SyntaxError)) {
        logger.error(details, message);
        return;
      }
      const problem = `Not valid JSON: ${jsonProblem(fs.readFileSync(configPath, 'utf8'), err)}`;
      logger.error(
        { ...details, err: new ConfigFileError(problem, problem) },
        message,
      );
    },
  };
}
