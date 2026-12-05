/**
 * OAuth2 credential store: reading, writing and refreshing the per
 * provider/account credential files under `oauth.credentialDir`.
 *
 * @packageDocumentation
 */

import fsp from 'node:fs/promises';

import { replaceFile } from '../util/replaceFile.js';

/** Contents of a stored OAuth2 credential file. */
export interface CredentialFile {
  provider: string;
  account: string;
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type: string;
  scope?: string;
  obtained_at: string;
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  /**
   * The token response's other fields (Salesforce `instance_url`, `id`,
   * ...), merged on every refresh (#275). Absent in older files.
   */
  extra?: Record<string, unknown>;
}

/** Token-response fields the credential keeps by name, not in `extra`. */
const NAMED_FIELDS = new Set([
  'access_token',
  'refresh_token',
  'token_type',
  'expires_in',
  'scope',
]);

/** Token fields never returned in `extra`, at any depth (Slack's `authed_user.access_token`). */
const PRIVATE_EXTRA = new Set(['access_token', 'refresh_token', 'id_token']);

/** A value with every {@link PRIVATE_EXTRA} field removed, at any depth. */
function withoutTokens(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutTokens);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !PRIVATE_EXTRA.has(key))
      .map(([key, field]) => [key, withoutTokens(field)]),
  );
}

/**
 * A token response's fields other than the named ones.
 *
 * @param tokenData - The token response.
 * @returns Its other fields, or undefined when there are none.
 */
export function extraFields(
  tokenData: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const extra = Object.fromEntries(
    Object.entries(tokenData).filter(([key]) => !NAMED_FIELDS.has(key)),
  );
  return Object.keys(extra).length ? extra : undefined;
}

/**
 * The credential fields a token response sets, for the first exchange and
 * every refresh alike: the access token, and the token type, refresh
 * token, expiry and scope when it sends them (a field it omits, or sends
 * as `null`, is left out, so a refresh keeps the stored one), plus its
 * other fields as `extra`.
 *
 * @param tokenData - The token response.
 * @returns The fields.
 */
export function tokenFields(
  tokenData: Record<string, unknown>,
): Partial<CredentialFile> & { access_token: string } {
  const fields: Partial<CredentialFile> & { access_token: string } = {
    access_token: tokenData.access_token as string,
  };
  if (tokenData.token_type != null)
    fields.token_type = tokenData.token_type as string;
  if (tokenData.refresh_token != null)
    fields.refresh_token = tokenData.refresh_token as string;
  if (tokenData.expires_in != null)
    fields.expires_in = tokenData.expires_in as number;
  if (tokenData.scope != null) fields.scope = tokenData.scope as string;
  const extra = extraFields(tokenData);
  if (extra) fields.extra = extra;
  return fields;
}

/**
 * The `extra` fields a caller may see (never an access, refresh or ID
 * token, nested ones included), or undefined when there are none.
 */
export function publicExtra(
  cred: CredentialFile,
): Record<string, unknown> | undefined {
  if (!cred.extra) return undefined;
  const shown = withoutTokens(cred.extra) as Record<string, unknown>;
  return Object.keys(shown).length ? shown : undefined;
}

/**
 * The credential's lifetime in seconds: its `expires_in`, else the
 * provider's `defaultExpiresIn`, else none (never expires).
 */
function lifetimeOf(
  cred: CredentialFile,
  defaultExpiresIn: number | undefined,
): number | undefined {
  return cred.expires_in ?? defaultExpiresIn;
}

/**
 * True when the credential has a lifetime (its own, or the provider's
 * `defaultExpiresIn`) and it has passed.
 */
export function isExpired(
  cred: CredentialFile,
  defaultExpiresIn?: number,
): boolean {
  const lifetime = lifetimeOf(cred, defaultExpiresIn);
  if (lifetime === undefined) return false;
  const obtainedMs = new Date(cred.obtained_at).getTime();
  return Date.now() > obtainedMs + lifetime * 1000;
}

/**
 * Whole seconds until the credential expires (never negative), or null when
 * it has no expiry.
 */
export function remainingSeconds(
  cred: CredentialFile,
  defaultExpiresIn?: number,
): number | null {
  const lifetime = lifetimeOf(cred, defaultExpiresIn);
  if (lifetime === undefined) return null;
  const obtainedMs = new Date(cred.obtained_at).getTime();
  const remaining = Math.floor(
    (obtainedMs + lifetime * 1000 - Date.now()) / 1000,
  );
  return Math.max(0, remaining);
}

/** True when a credential file exists at `filePath`. */
export async function credentialExists(filePath: string): Promise<boolean> {
  try {
    await fsp.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/** Read and parse a credential file. Throws when unreadable or not JSON. */
export async function readCredential(
  filePath: string,
): Promise<CredentialFile> {
  return JSON.parse(await fsp.readFile(filePath, 'utf8')) as CredentialFile;
}

/**
 * Write a credential file through the write path (`util/replaceFile.ts`).
 * Callers hold the file's lock.
 */
export async function writeCredential(
  filePath: string,
  cred: CredentialFile,
): Promise<void> {
  await replaceFile(filePath, JSON.stringify(cred, null, 2));
}

/**
 * Exchange `refreshToken` at the credential's token URL. Returns the
 * updated credential (not yet written), keeping the stored refresh token,
 * expiry and scope when the response omits them and merging its other
 * fields into `extra` (#275), or null when the token
 * endpoint refuses. Throws on network or parse failures.
 */
export async function refreshCredential(
  cred: CredentialFile,
  refreshToken: string,
): Promise<CredentialFile | null> {
  const params = new URLSearchParams();
  params.set('grant_type', 'refresh_token');
  params.set('refresh_token', refreshToken);
  params.set('client_id', cred.clientId);
  params.set('client_secret', cred.clientSecret);

  const response = await fetch(cred.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  if (!response.ok) return null;

  const fields = tokenFields(
    (await response.json()) as Record<string, unknown>,
  );
  return {
    ...cred,
    ...fields,
    obtained_at: new Date().toISOString(),
    ...(fields.extra && { extra: { ...cred.extra, ...fields.extra } }),
  };
}
