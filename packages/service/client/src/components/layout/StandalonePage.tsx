/**
 * The frame of a page outside the file browser (Runner, a runner job, System
 * status): the theme, the shared header with the caller's auth status and
 * key age, and the page body below it.
 */
import { type ReactNode, useMemo } from 'react';

import { Header } from '@/components/layout/Header';
import type { BreadcrumbItem } from '@/lib/apiTypes';
import { useAuthStatus } from '@/lib/AuthStatusContext';
import { useTheme } from '@/lib/theme';
import { computeKeyAge } from '@/lib/utils';

/** Props of {@link StandalonePage}. */
interface StandalonePageProps {
  /** The header's breadcrumbs. */
  breadcrumbs: BreadcrumbItem[];
  /** The page body, laid out in the column below the header. */
  children: ReactNode;
}

/** A page with the shared header, themed. */
export function StandalonePage({ breadcrumbs, children }: StandalonePageProps) {
  const [theme, toggleTheme] = useTheme();
  const { isInsider, searchEnabled, keyCreatedAt, rotateKey } = useAuthStatus();
  const keyAge = useMemo(() => computeKeyAge(keyCreatedAt), [keyCreatedAt]);

  return (
    <div
      className={`h-screen overflow-hidden ${theme === 'dark' ? 'dark' : ''}`}
    >
      <div className="h-full flex flex-col bg-background text-foreground">
        <Header
          breadcrumbs={breadcrumbs}
          isInsider={isInsider}
          searchEnabled={searchEnabled}
          theme={theme}
          onToggleTheme={toggleTheme}
          keyAge={keyAge}
          onRotateKey={rotateKey}
        />
        {children}
      </div>
    </div>
  );
}
