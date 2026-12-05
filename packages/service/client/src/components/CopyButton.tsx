/**
 * A copy button: the site's icon button, writing its text to the clipboard and showing a tick once copied (a cross when the clipboard refused).
 */
import { Copy } from 'lucide-react';
import { useState } from 'react';

import {
  type ActionState,
  StateIconButton,
} from '@/components/StateIconButton';

interface CopyButtonProps {
  /** What to copy (the real value, even when the page shows it masked). */
  text: string;
  /** What the button copies, as its tooltip and accessible name. */
  label: string;
}

/** How long the outcome shows. */
const OUTCOME_MS = 1500;

/** What the outcome is called, for assistive technology. */
const OUTCOME_TEXT: Partial<Record<ActionState, string>> = {
  done: 'Copied',
  error: 'Copy failed',
};

export function CopyButton({ text, label }: CopyButtonProps) {
  const [state, setState] = useState<ActionState>('idle');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('done');
    } catch {
      setState('error');
    }
    setTimeout(() => {
      setState('idle');
    }, OUTCOME_MS);
  };

  return (
    <StateIconButton
      icon={Copy}
      state={state}
      aria-label={label}
      title={label}
      onClick={() => void copy()}
    >
      <span className="sr-only" aria-live="polite">
        {OUTCOME_TEXT[state]}
      </span>
    </StateIconButton>
  );
}
