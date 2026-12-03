/**
 * A small Copy button: writes its text to the clipboard and says "Copied" for two seconds (or "Copy failed").
 */
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';

interface CopyButtonProps {
  /** What to copy (the real value, even when the page shows it masked). */
  text: string;
  /** Accessible label. */
  label: string;
}

/** How long the confirmation shows. */
const CONFIRM_MS = 2000;

export function CopyButton({ text, label }: CopyButtonProps) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState('failed');
    }
    setTimeout(() => {
      setState('idle');
    }, CONFIRM_MS);
  };

  return (
    <Button
      variant="outline"
      size="sm"
      aria-label={label}
      title={label}
      onClick={() => void copy()}
    >
      {state === 'copied' ? (
        <Check className="h-4 w-4" />
      ) : (
        <Copy className="h-4 w-4" />
      )}
      <span className="ml-1" aria-live="polite">
        {state === 'copied'
          ? 'Copied'
          : state === 'failed'
            ? 'Copy failed'
            : 'Copy'}
      </span>
    </Button>
  );
}
