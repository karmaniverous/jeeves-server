/**
 * The redaction of `GET /config` and of the `POST /config/apply` response (Decision 11), through jeeves' `redact` option and `redactConfig` (next-jeeves-0.13.md, Config redaction): every secret, and every field a consumer slice's `$secrets` names, is `[REDACTED]`, and a patch that writes the marker back is refused. The routes themselves are jeeves' standard handlers (`standard.ts`); config apply is bound to the file the service loaded (`getConfig().configPath`, from `--config`). A consumer slice's `key` is redacted whether or not its `$secrets` names it, since the server accepts it as a machine key either way. Pure, but for reading the running config.
 *
 * @packageDocumentation
 */

import { redactConfig, type RedactConfigOptions } from '@karmaniverous/jeeves';

import { getConfig, pendingRestartSettings } from '../config/index.js';
import type { RuntimeConfig } from '../config/types.js';

/**
 * The secrets of the running config, as `GET /config` and an apply reply
 * send it (the runtime shape, not the file's).
 */
export const CONFIG_REPLY_REDACTION: RedactConfigOptions = {
  paths: [
    'sessionSecret',
    'internalInsiderKey',
    'watcherApiKey',
    'googleAuth.clientSecret',
    'emailAuth.smtpUrl',
    'resolvedKeys.*.seed',
    'resolvedInsiders.*.seed',
    'resolvedInsiders.*.mcpSeed',
    // A slice's key is a seed whether or not its $secrets names it.
    'consumers.*.key',
  ],
};

/**
 * The same secrets in the config file's shape, where a patch to
 * `POST /config/apply` would write them: a patch carrying the marker at one
 * of them is refused (400 `JEEVES_CONFIG_REDACTED_WRITE`, nothing written).
 * A plain-string key entry is its seed (`keys.*`).
 */
export const CONFIG_FILE_REDACTION: RedactConfigOptions = {
  paths: [
    'auth.sessionSecret',
    'auth.google.clientSecret',
    'auth.email.smtpUrl',
    'watcherApiKey',
    'keys.*',
    'keys.*.key',
    'insiders.*.seed',
    'insiders.*.mcpSeed',
    'consumers.*.key',
  ],
};

/**
 * The running config in the shape `GET /config` sends it, before
 * redaction: as 3.16.1 sent it, `emailAuth` is `null` when email sign-in
 * is off.
 *
 * @param config - The running config.
 * @returns The config to redact and send.
 */
export function configReply(config: RuntimeConfig): RuntimeConfig {
  return { ...config, emailAuth: config.emailAuth ?? null };
}

/**
 * Return a redacted copy of the running config: the reply of `GET /config`.
 *
 * @param config - The running config.
 * @returns The copy, as JSON sees it.
 */
export function sanitizeConfig(config: RuntimeConfig): unknown {
  return redactConfig(configReply(config), CONFIG_REPLY_REDACTION);
}

/**
 * A config apply result with its `config` redacted like `GET /config`
 * (Decision 11): the running config, reloaded from the file just written,
 * through {@link sanitizeConfig}, and `restartRequired` when settings wait
 * for a restart (issue #402). Failures pass through.
 *
 * @param result - The apply handler's result.
 * @returns The result to send.
 */
export function redactApplyResult(result: { status: number; body: unknown }): {
  status: number;
  body: unknown;
} {
  const { body } = result;
  if (result.status !== 200 || typeof body !== 'object' || body === null)
    return result;
  if (!('config' in body)) return result;
  const restartRequired = pendingRestartSettings();
  return {
    ...result,
    body: {
      ...body,
      config: sanitizeConfig(getConfig()),
      ...(restartRequired.length > 0 ? { restartRequired } : {}),
    },
  };
}
