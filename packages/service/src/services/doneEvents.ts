/**
 * Logging the event of a change that already happened (a file written, a path created, copied, moved, renamed or deleted): a log that can't be written (a full disk, the log held open elsewhere) is reported on the server's console and never turns the finished change into an error, since a caller told 500 would try again a change that is done. Writes the event log.
 *
 * @packageDocumentation
 */

import { logOperationEvent, type OperationEvent } from './operationEvents.js';

/** The events logged after their change: the file writes and the path events. */
export type DoneEvent = Extract<
  OperationEvent,
  { paths: string[] } | { path: string; size: number }
>;

/**
 * Log the event of a change that is done. Never throws.
 *
 * @param event - The event.
 */
export function logDoneEvent(event: DoneEvent): void {
  try {
    logOperationEvent(event);
  } catch (error) {
    const subject = 'paths' in event ? event.paths.join(', ') : event.path;
    console.error(
      `[events] ${event.kind} of ${subject} was not logged:`,
      (error as Error).message,
    );
  }
}
