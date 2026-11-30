/**
 * Display rules of the System status page (Decision 76, #325): labels and
 * colours per component and state, and the overall state. Pure.
 */

import type { ServerResponse } from '@karmaniverous/jeeves-server-core';

/** The `systemStatus` reply. */
export type SystemStatus = ServerResponse<'systemStatus'>;

/** One component of it. */
export type ComponentStatus = SystemStatus['components'][number];

/** A component state. */
export type ComponentState = ComponentStatus['state'];

/** How often the page checks again. */
export const SYSTEM_STATUS_REFRESH_MS = 30_000;

/** Display names of the components. */
export const COMPONENT_LABELS: Readonly<
  Record<ComponentStatus['name'], string>
> = {
  server: 'jeeves-server',
  watcher: 'jeeves-watcher',
  qdrant: 'Qdrant',
  runner: 'jeeves-runner',
  meta: 'jeeves-meta',
  openclaw: 'OpenClaw gateway',
};

/** Label and badge classes per state. */
export const STATE_STYLES: Readonly<
  Record<ComponentState, { label: string; className: string }>
> = {
  up: {
    label: 'Up',
    className:
      'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
  },
  degraded: {
    label: 'Degraded',
    className:
      'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
  },
  down: {
    label: 'Down',
    className: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  },
  unknown: {
    label: 'Unknown',
    className: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-400',
  },
};

/** Severity order: the worst state wins. */
const SEVERITY: Readonly<Record<ComponentState, number>> = {
  up: 0,
  unknown: 1,
  degraded: 2,
  down: 3,
};

/**
 * The instance's overall state: its worst component's.
 *
 * @param components - The components.
 * @returns `up` when every component is up.
 */
export function overallState(
  components: readonly ComponentStatus[],
): ComponentState {
  return components.reduce<ComponentState>(
    (worst, { state }) => (SEVERITY[state] > SEVERITY[worst] ? state : worst),
    'up',
  );
}
