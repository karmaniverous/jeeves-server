/**
 * Shared parts of the wire departure lists: the departure shape every `departures*.ts` module uses. The 3.16 decision-citation constants are gone with the 3.16 departures they documented (the baseline is 3.16.1 itself); later 3.17 tasks add their own citation constants beside the departures they allow. Pure data.
 *
 * @packageDocumentation
 */

/** One approved departure. */
export interface WireDeparture {
  /** What the branch base sent, and why it changes. */
  before: string;
  /** The spec decision or design section that allows it. */
  allowedBy: string;
  /** HTTP status of the new reply. */
  status: number;
  /** The `code` of the new standard error body (error replies only). */
  code?: string;
}
