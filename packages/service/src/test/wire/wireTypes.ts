/**
 * The credential a test sends to the wire app. Share paths use the placeholder `{root}` (the content root's URL path, without its leading slash): it differs between Windows and Linux. Types only.
 *
 * @packageDocumentation
 */

/** A login-seed identity configured in the wire config. */
export type WireInsider = 'admin' | 'scoped';

/** A machine key configured in the wire config. */
export type WireMachine = 'primary' | 'scoped' | 'internal';

/** Kinds of share credential (signed by an insider's or a key's seed). */
export type WireShareKind =
  'path' | 'expiring' | 'expired' | 'deep' | 'deepDirs';

/**
 * The credential a scenario sends.
 *
 * - `session`: the `jeeves_session` cookie the server issues for the insider.
 * - `insiderKey`: the insider key derived from the insider's login seed.
 * - `machineKey`: the insider key derived from a machine seed.
 * - `share`: an outsider key for `path`, signed by `signer`.
 * - `apiKey`: the raw machine seed in `X-API-Key` (`/key`, `/insider-key`).
 * - `badKey`: a well-formed key no seed produced.
 */
export type WireCred =
  | { session: WireInsider }
  | { insiderKey: WireInsider }
  | { machineKey: WireMachine }
  | {
      share: WireShareKind;
      /** Decoded content path, with `{root}`. */
      path: string;
      signer?: WireInsider | 'primary';
      /** Deep share depth (default 1). */
      depth?: number;
    }
  | { apiKey: WireMachine | 'unknown' }
  | { badKey: true };
