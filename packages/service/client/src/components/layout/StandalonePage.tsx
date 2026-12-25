/**
 * The frame of an app page outside the file browser (Runner, a runner job, System status, Connect): the theme, the shared header with the caller's auth status and key age, and the page body below it.
 */
import { type ReactNode } from 'react';

import { PageHeader } from '@/components/layout/PageHeader';
import type { BreadcrumbItem } from '@/lib/apiTypes';
import { useTheme } from '@/lib/theme';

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

  return (
    <div
      className={`h-screen overflow-hidden ${theme === 'dark' ? 'dark' : ''}`}
    >
      <div className="h-full flex flex-col bg-background text-foreground">
        <PageHeader
          breadcrumbs={breadcrumbs}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        {children}
      </div>
    </div>
  );
}
