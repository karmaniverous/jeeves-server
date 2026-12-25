/**
 * Which entries of a contents list are collapsed: none at first.
 */
import { useCallback, useState } from 'react';

/** The collapsed entries, and how to change them. */
export function useCollapsed() {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

  /** Collapse or expand an entry. */
  const toggleCollapse = useCallback((slug: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  }, []);

  /** Expand entries, whether they are collapsed or not. */
  const expand = useCallback((slugs: string[]) => {
    setCollapsed(
      (prev) => new Set([...prev].filter((s) => !slugs.includes(s))),
    );
  }, []);

  return { collapsed, toggleCollapse, expand };
}
