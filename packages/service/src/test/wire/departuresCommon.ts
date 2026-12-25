/**
 * The shape of an approved wire departure, which every `departures*.ts` module uses. The baseline is 3.21.0 itself, re-recorded for 3.22; a task that changes a reply adds its citation constant beside the departure it allows, and names the releases whose migration guides describe it. Pure data.
 *
 * @packageDocumentation
 */

/** What every departure states. */
interface DepartureBase {
  /** What the branch base sent, and why it changes. */
  before: string;
  /** The spec decision or design section that allows it. */
  allowedBy: string;
  /**
   * The releases whose migration guide (`guides/migrating-to-<release>.md`)
   * names the departure: each release that changed the reply.
   */
  guides: readonly MigrationGuide[];
}

/** A departure whose new reply is pinned whole. */
export interface PinnedDeparture extends DepartureBase {
  /** HTTP status of the new reply. */
  status: number;
  /** The `code` of the new standard error body (error replies only). */
  code?: string;
  /**
   * SHA-256 of the new normalised record (`JSON.stringify` of what
   * `runScenario` returns), so a later change to a departed reply fails
   * like a change to any other.
   */
  recordSha256: string;
}

/**
 * A departure of a reply that shows the running config (`showsConfig`): the
 * settings it no longer carries. Its status, headers and every other setting still answer as recorded.
 */
export interface ConfigDeparture extends DepartureBase {
  /** Dotted paths, in the reply's body, of the settings that are gone. */
  retired: readonly string[];
}

/** One approved departure. */
export type WireDeparture = PinnedDeparture | ConfigDeparture;

/** A release with a migration guide that names departures. */
export type MigrationGuide = '3.22';
