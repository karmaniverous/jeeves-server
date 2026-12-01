/**
 * Which PlantUML jar postinstall downloads, and when an installed one must
 * be replaced. Since 1.2026.4 the stock release jar (`plantuml-<version>.jar`)
 * writes PDF itself (OpenPDF), so it is the jar; up to 1.2026.3 only the
 * `plantuml-pdf` build did, and the stock jar wrote an empty file for
 * `-tpdf` (#328). Pure; plain JavaScript, because it runs at postinstall,
 * before (and without) any TypeScript tooling.
 */

/** The pinned PlantUML release: the latest. */
export const PLANTUML_VERSION = 'v1.2026.10';

/** The jar variant: `stock` (`plantuml-<version>.jar`) or `pdf` (`plantuml-pdf-<version>.jar`). */
export const PLANTUML_VARIANT = 'stock';

/**
 * What `vendor/.plantuml-version` records for an installed jar: the
 * version and the variant, so a stock jar of the same version (recorded as
 * the bare version) is replaced.
 *
 * @param {string} version - The release tag (`v1.2026.10`).
 * @param {string} variant - The jar variant (`stock` or `pdf`).
 * @returns {string} The marker.
 */
export function jarMarker(
  version = PLANTUML_VERSION,
  variant = PLANTUML_VARIANT,
) {
  return `${version}-${variant}`;
}

/**
 * The release asset URL of a jar.
 *
 * @param {string} version - The release tag (`v1.2026.10`).
 * @param {string} variant - The jar variant (`stock` or `pdf`).
 * @returns {string} The URL.
 */
export function jarUrl(version = PLANTUML_VERSION, variant = PLANTUML_VARIANT) {
  const name = variant === 'stock' ? 'plantuml' : `plantuml-${variant}`;
  return `https://github.com/plantuml/plantuml/releases/download/${version}/${name}-${version.slice(1)}.jar`;
}

/**
 * Whether the installed jar must be (re)downloaded.
 *
 * @param {boolean} jarExists - `vendor/plantuml.jar` exists.
 * @param {string | undefined} installedMarker - The recorded marker, if any.
 * @returns {boolean} True unless the wanted jar is already installed.
 */
export function needsDownload(jarExists, installedMarker) {
  return !jarExists || installedMarker?.trim() !== jarMarker();
}
