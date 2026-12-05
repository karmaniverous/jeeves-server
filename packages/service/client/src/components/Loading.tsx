/**
 * The site's loading line: a spinner and what is loading, in muted text.
 */
import { Loader2 } from 'lucide-react';

/** Props of {@link Loading}. */
interface LoadingProps {
  /** What is happening. */
  label?: string;
  /** Extra classes (spacing, centring). */
  className?: string;
}

/** A spinner and a label. */
export function Loading({
  label = 'Loading...',
  className = '',
}: LoadingProps) {
  return (
    <div
      className={`flex items-center gap-2 text-muted-foreground text-sm ${className}`}
    >
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  );
}
