/**
 * Where an action with an outcome stands, and how that shows: its own icon while idle, a spinner while it runs, a green tick once done, a red cross when it failed. Pure.
 */
import { Check, Loader2, type LucideIcon, X } from 'lucide-react';

/** Where an action stands. */
export type ActionState = 'idle' | 'loading' | 'done' | 'error';

/** How a state shows. */
interface ActionStateLook {
  /** The icon to show. */
  Icon: LucideIcon;
  /** The icon's colour class; empty while idle or running. */
  color: string;
  /** The class that spins the icon while the action runs; empty otherwise. */
  spin: string;
}

/**
 * How an action's state shows.
 *
 * @param state - Where the action stands.
 * @param idle - The icon shown while idle.
 * @returns The icon, its colour class and its spin class.
 */
export function actionStateLook(
  state: ActionState,
  idle: LucideIcon,
): ActionStateLook {
  switch (state) {
    case 'done':
      return { Icon: Check, color: 'text-green-500', spin: '' };
    case 'error':
      return { Icon: X, color: 'text-red-500', spin: '' };
    case 'loading':
      return { Icon: Loader2, color: '', spin: 'animate-spin' };
    case 'idle':
      return { Icon: idle, color: '', spin: '' };
  }
}
