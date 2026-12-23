/**
 * The fixed ceilings of the size, time and expiry limits (Decision 53; `files.textMaxMb` and `files.uploadLinkTtlMinutes` from 3.18, Decisions 97, 111): config can lower each limit, never raise it past its ceiling, so a catalog `bodyLimit` set from a ceiling holds whatever config says. The defaults are what a server uses when config leaves a limit out (the spec's next-api.md, Config keys). Pure data.
 *
 * @packageDocumentation
 */

/** One kibibyte. */
const KiB = 1024;

/** One mebibyte. */
const MiB = 1024 * KiB;

/** The highest value config may set for each limit. */
export const CONFIG_LIMIT_CEILINGS = {
  /** `mcp.maxImageBytes`: the `fileImage` cap and jeeves's `maxImageBytes`. */
  mcpMaxImageBytes: 5 * MiB,
  /** `mcp.maxTextBytes`: the `maxBytes` fixed on the MCP `fileContent` tool. */
  mcpMaxTextBytes: 5 * MiB,
  /** `files.createBase64MaxBytes`: decoded `contentBase64` of `fileCreate`. */
  filesCreateBase64MaxBytes: MiB,
  /** `files.uploadMaxMb`: a `fileUpload` body, in MiB. */
  filesUploadMaxMb: 100,
  /** `files.downloadLinkTtlMinutes`: a `downloadLink`'s expiry. */
  filesDownloadLinkTtlMinutes: 1440,
  /** `files.uploadLinkTtlMinutes`: an `uploadLink`'s expiry (Decision 97). */
  filesUploadLinkTtlMinutes: 60,
  /**
   * `files.textMaxMb`: the largest text file `fileEdit`, a ranged read and
   * `find` read whole, in MiB (Decision 111).
   */
  filesTextMaxMb: 128,
  /**
   * `diagrams.render.timeoutMs`: a `renderDiagram` render, and the longest
   * any local diagram render waits for a render slot.
   */
  diagramsRenderTimeoutMs: 60_000,
  /** `diagrams.render.maxSourceBytes`: a `renderDiagram` source. */
  diagramsRenderMaxSourceBytes: MiB,
  /** `diagrams.render.maxConcurrent`: local diagram renders at once. */
  diagramsRenderMaxConcurrent: 16,
} as const;

/** What a server uses for each limit config leaves out. */
export const CONFIG_LIMIT_DEFAULTS = {
  /** `mcp.maxImageBytes`: 5 MiB, already the ceiling. */
  mcpMaxImageBytes: 5 * MiB,
  /** `mcp.maxTextBytes`: 1 MiB. */
  mcpMaxTextBytes: MiB,
  /** `files.createBase64MaxBytes`: 1 MiB, already the ceiling. */
  filesCreateBase64MaxBytes: MiB,
  /** `files.uploadMaxMb`, in MiB. */
  filesUploadMaxMb: 50,
  /** `files.downloadLinkTtlMinutes`: an hour. */
  filesDownloadLinkTtlMinutes: 60,
  /** `files.uploadLinkTtlMinutes`: a quarter of an hour. */
  filesUploadLinkTtlMinutes: 15,
  /** `files.textMaxMb`, in MiB. */
  filesTextMaxMb: 32,
  /** `diagrams.render.timeoutMs`: 30 seconds. */
  diagramsRenderTimeoutMs: 30_000,
  /** `diagrams.render.maxSourceBytes`: 256 KiB. */
  diagramsRenderMaxSourceBytes: 256 * KiB,
  /** `diagrams.render.maxConcurrent`: renders at once, across every caller. */
  diagramsRenderMaxConcurrent: 4,
  /** `browse.sortCacheSeconds`: the sorted-listing cache (no ceiling). */
  browseSortCacheSeconds: 30,
} as const;
