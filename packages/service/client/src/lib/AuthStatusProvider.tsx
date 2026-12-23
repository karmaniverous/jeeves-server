/**
 * Auth status provider component.
 *
 * Fetches /api/auth/status once on mount to populate display-level auth
 * state (email, picture, isInsider). No auth gating — the server-side gate
 * (#253) guarantees authentication before the SPA loads.
 */
import type { ReactNode } from 'react';
import { useCallback, useEffect, useState } from 'react';

import { AuthStatusContext, isInsiderSession } from './AuthStatusContext';
import { client, server } from './server';

export function AuthStatusProvider({ children }: { children: ReactNode }) {
  const [email, setEmail] = useState<string | undefined>();
  const [picture, setPicture] = useState<string | undefined>();
  const [isInsider, setIsInsider] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [keyCreatedAt, setKeyCreatedAt] = useState<string | null | undefined>();
  const [searchEnabled, setSearchEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const browsePath = window.location.pathname.replace(/^\/browse/, '') || '/';
    // `client`, not `server`: no credential is a status, not a sign-in.
    client
      .authStatus({ path: browsePath })
      .then((status) => {
        setEmail(status.email);
        setPicture(status.picture);
        setIsInsider(status.isInsider);
        setIsAdmin(!!status.isAdmin);
        setHasSession(isInsiderSession(status));
        setSearchEnabled(!!status.searchEnabled);
        setKeyCreatedAt(status.keyCreatedAt);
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
        keyCreatedAt,
        rotateKey,
      }}
    >
      {children}
    </AuthStatusContext.Provider>
  );
}
