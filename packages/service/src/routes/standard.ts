/**
 * Handlers of jeeves' three standard entries (`status`, `config`, `configApply`), from core's handler factories through `standardHandlers`: `status` adds the sign-in redirect URIs, hides the admin-only details from callers that aren't admin (Decision 22) and carries the Claude plugin's `claude` object while a build is served (spec 3.20 Design 5), with `jeeves-admin`'s versions while it is offered (spec 3.22 Design 6); `config` and its apply response are redacted through jeeves' `redact` option (Decision 11), and an apply that writes the marker back is refused.
 *
 * @packageDocumentation
 */

import {
  createConfigApplyHandler,
  createConfigQueryHandler,
} from '@karmaniverous/jeeves';
import { standardHandlers } from '@karmaniverous/jeeves/fastify';
import type { ServerResponse } from '@karmaniverous/jeeves-server-core';

import { type HandlersFor, ok } from '../api/handlerTypes.js';
import { getConfig } from '../config/index.js';
import { serverDescriptor } from '../descriptor.js';
import { adminPlugin } from '../services/claude/adminPlugin.js';
import { claudePlugin } from '../services/claude/claudePlugin.js';
import { withConfigLock } from '../util/configPersist.js';
import { applyLogger } from './applyLogger.js';
import {
  CONFIG_FILE_REDACTION,
  CONFIG_REPLY_REDACTION,
  configReply,
  redactApplyResult,
} from './config.js';
import { handleStatus, statusBodyFor } from './status.js';

/** The body the `status` entry sends. */
type StatusResponseBody = ServerResponse<'status'>;

/**
 * The `status`, `config` and `configApply` handlers.
 *
 * @returns The handlers.
 */
export function standardServerHandlers(): HandlersFor<
  'status' | 'config' | 'configApply'
> {
  const standard = standardHandlers({
    status: handleStatus,
    // Redacted before any JSONPath, so `?path=` can't reach a secret.
    config: createConfigQueryHandler(() => configReply(getConfig()), {
      redact: CONFIG_REPLY_REDACTION,
    }),
    // Bound per request to the file the service loaded (--config), under
    // its lock, so an apply never overwrites a key rotation or revocation
    // written meanwhile (409 while one holds the lock).
    configApply: (request, logger) =>
      withConfigLock(async () => {
        const { configPath } = getConfig();
        return redactApplyResult(
          await createConfigApplyHandler(
            serverDescriptor,
            configPath,
            // Refuses a patch carrying the marker at a secret's place in
            // the file; the reply's config is the running one, redacted.
            { redact: CONFIG_FILE_REDACTION },
          )(request, logger && applyLogger(logger, configPath)),
        );
      }),
  });
  return {
    status: async (_input, request) => {
      const { body } = await handleStatus();
      // The plugin's versions while a build is served (spec 3.20 Design 5).
      const claude = claudePlugin()?.status();
      // And jeeves-admin's, while it is offered (spec 3.22 Design 6).
      const admin = adminPlugin()?.status();
      // Core types `health` loosely; strict response validation checks it.
      const answer: object = {
        ...statusBodyFor(body, request),
        ...(claude
          ? { claude: { ...claude, ...(admin ? { admin } : {}) } }
          : {}),
      };
      return ok(answer as StatusResponseBody);
    },
    config: standard.config,
    configApply: standard.configApply,
  };
}
