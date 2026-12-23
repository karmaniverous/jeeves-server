/**
 * The site's icon button for an action with an outcome: its icon while idle, a spinner while the action runs, a green tick once done, a red cross when it failed. The trigger of every action dropdown (copy share link, download) and the copy buttons.
 */
import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';

import { Button } from '@/components/ui/button';
import { type ActionState, actionStateLook } from '@/lib/actionState';

export type { ActionState };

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
  const { Icon, color: stateColor, spin } = actionStateLook(state, IdleIcon);
  const idleColor = onHeader
    ? 'text-zinc-300 hover:text-white hover:bg-white/10'
    : 'text-muted-foreground hover:text-foreground';

  return (
    <Button
      {...props}
      variant="ghost"
      size="icon"
      className={`${compact ? 'h-7 w-7' : 'h-8 w-8'} ${stateColor || idleColor}`}
      disabled={disabled === true || state === 'loading'}
    >
      <Icon className={`${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} ${spin}`} />
      {children}
    </Button>
  );
}
