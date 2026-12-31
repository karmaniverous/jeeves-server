/**
 * Auth status context and hook — display state only, no gating.
 *
 * Since the server-side auth gate (#253) guarantees authentication before the
 * SPA loads, this context only provides display-level information (email,
 * picture, isInsider flags, key rotation, the level on the Runner page).
 */
import type { Permission } from '@karmaniverous/jeeves-server-core/catalog';
import type { ServerResponse } from '@karmaniverous/jeeves-server-sdk';
import { createContext, useContext } from 'react';

/** Auth status state exposed to consumers. */
export interface AuthStatusState {
  email?: string;
  picture?: string;
  isInsider: boolean;
  /**
   * An insider signed in with a browser session (not a key in the URL): the
   * Connect page is for them (Decision 35).
   */
  hasSession?: boolean;
  /** An insider with no scopes: may copy Event links (#298). */
  isAdmin: boolean;
  /** The status has been fetched (or failed): until then nothing is known. */
  loaded: boolean;
  searchEnabled: boolean;
  /** The level on the Runner page (`/runner`): null hides it. */
  runnerLevel: Permission | null;
  keyCreatedAt?: string | null;
  rotateKey: () => Promise<void>;
}

export const AuthStatusContext = createContext<AuthStatusState>({
  isInsider: false,
  isAdmin: false,
  loaded: true,
  searchEnabled: false,
  runnerLevel: null,
  rotateKey: () => Promise.resolve(),
});

/**
 * Whether an auth status is an insider's browser session: `authStatus`
 * names a key caller `key:<name>`, a session by its email.
 *
 * @param status - The status's `isInsider` and `email`.
 * @returns `true` for an insider session.
 */
export const isInsiderSession = (status: {
  isInsider: boolean;
  email?: string;
}): boolean =>
  status.isInsider && !!status.email && !status.email.startsWith('key:');

/**
 * The level on the Runner page that an auth status gives.
 *
 * @param status - The answer to an `authStatus` that checked `/runner`.
 * @returns The level; everything for an insider the server gives none for
 *   (one with their key in the URL).
 */
export const runnerLevelOf = ({
  isInsider,
  access,
}: ServerResponse<'authStatus'>): Permission | null =>
  access ? (access[0]?.level ?? null) : isInsider ? 'destructive' : null;

/** Returns auth display state for the current user. */
export function useAuthStatus(): AuthStatusState {
  return useContext(AuthStatusContext);
}
