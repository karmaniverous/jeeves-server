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
  mcpMaxImageBytes: 5 * MiB,
  mcpMaxTextBytes: MiB,
  filesCreateBase64MaxBytes: MiB,
  filesUploadMaxMb: 50,
  filesDownloadLinkTtlMinutes: 60,
  filesUploadLinkTtlMinutes: 15,
  filesTextMaxMb: 32,
  diagramsRenderTimeoutMs: 30_000,
  diagramsRenderMaxSourceBytes: 256 * KiB,
  diagramsRenderMaxConcurrent: 4,
  /** `browse.sortCacheSeconds`: the sorted-listing cache (no ceiling). */
  browseSortCacheSeconds: 30,
} as const;
