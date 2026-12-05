/**
 * The shared header of a page outside the file browser (app pages and document pages alike): the caller's auth status and key age from the auth context, breadcrumbs that are app routes.
 */
import { useMemo } from 'react';

import { Header } from '@/components/layout/Header';
import type { BreadcrumbItem } from '@/lib/apiTypes';
import { useAuthStatus } from '@/lib/AuthStatusContext';
import { computeKeyAge } from '@/lib/utils';

/** Props of {@link PageHeader}. */
interface PageHeaderProps {
  /** The header's breadcrumbs; each `path` is an app route without `/`. */
  breadcrumbs: BreadcrumbItem[];
  /** The page's theme. */
  theme: 'light' | 'dark';
  /** Switch the theme. */
  onToggleTheme: () => void;
}

/** The header every page outside the file browser shows. */
export function PageHeader({
  breadcrumbs,
  theme,
  onToggleTheme,
}: PageHeaderProps) {
  const { isInsider, searchEnabled, keyCreatedAt } = useAuthStatus();
  const keyAge = useMemo(() => computeKeyAge(keyCreatedAt), [keyCreatedAt]);

  return (
    <Header
      breadcrumbs={breadcrumbs}
      appRoutes
      isInsider={isInsider}
      searchEnabled={searchEnabled}
      theme={theme}
      onToggleTheme={onToggleTheme}
      keyAge={keyAge}
      showKeyMenu
    />
  );
}
