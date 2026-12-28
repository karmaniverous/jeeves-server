/**
 * The site's error banner: why a page's request failed, in a red box above the page's content.
 */
import type { ReactNode } from 'react';

/** Why a request failed. */
export function ErrorBanner({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 px-4 py-3 rounded-lg text-sm"
    >
      {children}
    </div>
  );
}
