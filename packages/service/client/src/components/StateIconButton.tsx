/**
 * The site's icon button for an action with an outcome: its icon while idle, a spinner while the action runs, a green tick once done, a red cross when it failed. The trigger of every action dropdown (copy share link, download) and the copy buttons.
 */
import { Check, Loader2, type LucideIcon, X } from 'lucide-react';
import type { ComponentProps } from 'react';

import { Button } from '@/components/ui/button';

/** Where an action stands. */
export type ActionState = 'idle' | 'loading' | 'done' | 'error';

/** Props of {@link StateIconButton}. */
interface StateIconButtonProps extends Omit<
  ComponentProps<typeof Button>,
  'variant' | 'size'
> {
  /** Icon shown while idle. */
  icon: LucideIcon;
  /** Where the action stands. */
  state: ActionState;
  /** Small, for rows. */
  compact?: boolean;
  /** On the dark header bar. */
  onHeader?: boolean;
}

/** An icon button that shows its action's state. */
export function StateIconButton({
  icon: IdleIcon,
  state,
  compact,
  onHeader,
  disabled,
  children,
  ...props
}: StateIconButtonProps) {
  const Icon =
    state === 'done'
      ? Check
      : state === 'error'
        ? X
        : state === 'loading'
          ? Loader2
          : IdleIcon;
  const stateColor =
    state === 'done'
      ? 'text-green-500'
      : state === 'error'
        ? 'text-red-500'
        : '';
  const idleColor = onHeader
    ? 'text-zinc-300 hover:text-white hover:bg-white/10'
    : 'text-muted-foreground hover:text-foreground';

  return (
    <Button
      {...props}
      variant="ghost"
      size="icon"
      className={`${compact ? 'h-7 w-7' : 'h-8 w-8'} ${stateColor || idleColor}`}
      disabled={disabled || state === 'loading'}
    >
      <Icon
        className={`${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} ${state === 'loading' ? 'animate-spin' : ''}`}
      />
      {children}
    </Button>
  );
}
