/**
 * The shape of an approved wire departure, which every `departures*.ts` module uses. The 3.17 departures and their decision-citation constants are gone with the 3.16.1 baseline they departed from (the baseline is 3.17.0 itself, re-recorded for 3.18); a task that changes a reply adds its citation constant beside the departure it allows, and names the releases whose migration guides describe it. Pure data.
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
  /**
   * SHA-256 of the new normalised record (`JSON.stringify` of what
   * `runScenario` returns), so a later change to a departed reply fails
   * like a change to any other.
   */
  recordSha256: string;
  /** The `code` of the new standard error body (error replies only). */
  code?: string;
  /**
   * The releases whose migration guide (`guides/migrating-to-<release>.md`)
   * names the departure: each release that changed the reply.
   */
  guides: readonly MigrationGuide[];
}

/** A release with a migration guide that names departures. */
export type MigrationGuide = '3.18' | '3.19';
