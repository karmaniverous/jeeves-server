/**
 * The site's error banner: why a page's request failed, in a red box above the page's content.
 */
import type { ReactNode } from 'react';

interface ErrorBannerProps {
  children: ReactNode;
  /** Not announced: what it says was so before the page came up. */
  silent?: boolean;
}

/** Why a request failed. */
export function ErrorBanner({ children, silent = false }: ErrorBannerProps) {
  return (
    <div
      role={silent ? undefined : 'alert'}
      className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 px-4 py-3 rounded-lg text-sm"
    >
      {children}
    </div>
  );
}
