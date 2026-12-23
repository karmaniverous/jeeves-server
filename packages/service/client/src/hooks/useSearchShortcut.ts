/**
 * The search shortcut: Ctrl/Cmd+K opens search from anywhere on the page.
 */
import { useEffect } from 'react';

/**
 * Listen for Ctrl/Cmd+K while search is available.
 *
 * @param enabled - Whether this page offers search.
 * @param onOpen - Opens it; keep its identity stable between renders.
 */
export function useSearchShortcut(enabled: boolean, onOpen: () => void): void {
  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        onOpen();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled, onOpen]);
}
