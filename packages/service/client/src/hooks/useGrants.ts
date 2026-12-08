/**
 * The Connected apps card's data (spec 3.19 §8.2; Decision 144): the calling insider's grants (`grants`, an empty list where the authorization server is off) and revoking one (`grantRevoke`). A revoked grant leaves the list; a 404 (already gone: revoked elsewhere, idle-expired or ended with the sessions) reloads the list rather than failing. Calls go through `client`, so a caller without a browser session gets a message instead of a sign-in redirect loop.
 */
import { useCallback, useEffect, useState } from 'react';

import type { GrantSummary } from '@karmaniverous/jeeves-server-core';
import { isServerError } from '@karmaniverous/jeeves-server-sdk';

import { client } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

/** The hook's state, and the revocation. */
export interface GrantsState {
  /** The grants, once loaded. */
  grants: GrantSummary[] | null;
  /** Why loading failed, if it did. */
  loadError: string | null;
  /** Why the last revocation failed, if it did. */
  revokeError: string | null;
  /** A revocation is running. */
  busy: boolean;
  /** Revoke a grant (after the user confirmed); `true` once it is gone. */
  revoke: (id: string) => Promise<boolean>;
}

/** Why the grants couldn't be loaded. */
const loadErrorMessage = (e: unknown): string =>
  errorMessage(e, 'Could not load your connected apps.');

/**
 * Load the caller's grants, and revoke one on request.
 *
 * @returns The grants state.
 */
export function useGrants(): GrantsState {
  const [grants, setGrants] = useState<GrantSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setGrants(await client.grants());
      setLoadError(null);
    } catch (e) {
      setLoadError(loadErrorMessage(e));
    }
  }, []);

  useEffect(() => {
    let active = true;
    client
      .grants()
      .then((loaded) => {
        if (active) setGrants(loaded);
      })
      .catch((e: unknown) => {
        if (active) setLoadError(loadErrorMessage(e));
      });
    return () => {
      active = false;
    };
  }, []);

  const revoke = useCallback(
    async (id: string) => {
      setBusy(true);
      setRevokeError(null);
      try {
        await client.grantRevoke({ id });
        setGrants((current) => current?.filter((g) => g.id !== id) ?? null);
        return true;
      } catch (e) {
        if (isServerError(e) && e.code === 'SERVER_NOT_FOUND') {
          await load();
          return true;
        }
        setRevokeError(errorMessage(e, 'Could not disconnect the app.'));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  return { grants, loadError, revokeError, busy, revoke };
}
