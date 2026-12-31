/**
 * Auth status provider component.
 *
 * Fetches /api/auth/status once on mount to populate display-level auth
 * state (email, picture, isInsider, the level on the Runner page). No auth gating — the server-side gate
 * (#253) guarantees authentication before the SPA loads.
 */
import type { Permission } from '@karmaniverous/jeeves-server-core/catalog';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useState } from 'react';

import {
  AuthStatusContext,
  isInsiderSession,
  runnerLevelOf,
} from './AuthStatusContext';
import { client, server } from './server';

export function AuthStatusProvider({ children }: { children: ReactNode }) {
  const [email, setEmail] = useState<string | undefined>();
  const [picture, setPicture] = useState<string | undefined>();
  const [isInsider, setIsInsider] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [keyCreatedAt, setKeyCreatedAt] = useState<string | null | undefined>();
  const [searchEnabled, setSearchEnabled] = useState(false);
  const [runnerLevel, setRunnerLevel] = useState<Permission | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const browsePath = window.location.pathname.replace(/^\/browse/, '') || '/';
    // `client`, not `server`: no credential is a status, not a sign-in.
    client
      .authStatus({ path: browsePath, check: ['/runner'] })
      .then((status) => {
        setEmail(status.email);
        setPicture(status.picture);
        setIsInsider(status.isInsider);
        setIsAdmin(!!status.isAdmin);
        setHasSession(isInsiderSession(status));
        setSearchEnabled(!!status.searchEnabled);
        setKeyCreatedAt(status.keyCreatedAt);
        setRunnerLevel(runnerLevelOf(status));
      })
      .catch(() => undefined)
      .finally(() => {
        setLoaded(true);
      });
  }, []);

  const rotateKey = useCallback(async () => {
    const result = await server.rotateKey();
    setKeyCreatedAt(result.keyCreatedAt);
  }, []);

  return (
    <AuthStatusContext.Provider
      value={{
        email,
        picture,
        isInsider,
        isAdmin,
        hasSession,
        loaded,
        searchEnabled,
        runnerLevel,
        keyCreatedAt,
        rotateKey,
      }}
    >
      {children}
    </AuthStatusContext.Provider>
  );
}
