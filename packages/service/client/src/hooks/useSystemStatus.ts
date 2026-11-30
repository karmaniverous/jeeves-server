/**
 * The System status page's checks (Decision 76, #325): one now, then every
 * {@link SYSTEM_STATUS_REFRESH_MS} while enabled. A check never overlaps a
 * running one, and a reply that arrives after the page closed or the hook
 * was disabled is dropped.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';
import {
  SYSTEM_STATUS_REFRESH_MS,
  type SystemStatus,
} from '@/lib/systemStatus';

/** The checks' state, and a way to check now. */
export interface SystemStatusChecks {
  status: SystemStatus | null;
  error: string | null;
  /** A check is running. */
  loading: boolean;
  /** Check now, unless a check is running. */
  checkNow: () => void;
}

/**
 * Check the system while `enabled`.
 *
 * @param enabled - Whether to check (the caller is an admin).
 * @returns The checks' state.
 */
export function useSystemStatus(enabled: boolean): SystemStatusChecks {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const inFlight = useRef(false);
  const active = useRef(false);

  const check = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    try {
      const reply = await server.systemStatus();
      if (!active.current) return;
      setStatus(reply);
      setError(null);
    } catch (e) {
      if (active.current)
        setError(errorMessage(e, 'Could not check the system'));
    } finally {
      inFlight.current = false;
      if (active.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    active.current = true;
    queueMicrotask(() => {
      void check();
    });
    const timer = setInterval(() => void check(), SYSTEM_STATUS_REFRESH_MS);
    return () => {
      active.current = false;
      clearInterval(timer);
    };
  }, [enabled, check]);

  const checkNow = useCallback(() => {
    void check();
  }, [check]);

  return { status, error, loading, checkNow };
}
