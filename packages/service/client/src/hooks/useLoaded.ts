/**
 * Load one server reply when a component mounts: the reply once it arrives, or a message saying why it couldn't be loaded. A reply that arrives after the component unmounted is dropped.
 */
import { useEffect, useState } from 'react';

import { errorMessage } from '@/lib/serverErrors';

/** The reply, or why it couldn't be loaded. */
export interface Loaded<T> {
  /** The reply, once loaded. */
  value: T | null;
  /** Why loading failed, if it did. */
  loadError: string | null;
}

/**
 * Load a reply once.
 *
 * @param load - The call (stable: it runs once).
 * @param failure - What to say when the server gives no message.
 * @returns The reply, or why it couldn't be loaded.
 */
export function useLoaded<T>(
  load: () => Promise<T>,
  failure: string,
): Loaded<T> {
  const [state, setState] = useState<Loaded<T>>({
    value: null,
    loadError: null,
  });

  useEffect(() => {
    let active = true;
    load()
      .then((value) => {
        if (active) setState({ value, loadError: null });
      })
      .catch((e: unknown) => {
        if (active)
          setState({ value: null, loadError: errorMessage(e, failure) });
      });
    return () => {
      active = false;
    };
  }, [load, failure]);

  return state;
}
