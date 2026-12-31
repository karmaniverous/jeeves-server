/**
 * The page's one short error message (`ErrorToast`): shows the newest and takes it away after 5 seconds.
 */
import { useCallback, useEffect, useState } from 'react';

const SHOWN_MS = 5000;

/**
 * Hold the message.
 *
 * @returns The message to show, if any, and how to show one.
 */
export function useErrorToast() {
  // An object, so that the same message shown again gets its full time.
  const [error, setError] = useState<{ message: string } | null>(null);

  const showError = useCallback((message: string) => {
    setError({ message });
  }, []);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => {
      setError(null);
    }, SHOWN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [error]);

  return { error: error?.message, showError };
}
