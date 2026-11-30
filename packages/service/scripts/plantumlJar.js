/**
 * Which PlantUML jar postinstall downloads, and when an installed one must
 * be replaced. The PDF-enabled release asset (`plantuml-pdf-<version>.jar`)
 * bundles the Batik/FOP libraries PDF output needs; the stock jar writes an
 * empty file for `-tpdf` (#328). Pure; plain JavaScript, because it runs at
 * postinstall, before (and without) any TypeScript tooling.
 */

/** The pinned PlantUML release. */
export const PLANTUML_VERSION = 'v1.2026.2';

/** The jar variant: PlantUML's PDF-enabled build. */
export const PLANTUML_VARIANT = 'pdf';

/**
 * What `vendor/.plantuml-version` records for an installed jar: the
 * version and the variant, so a stock jar of the same version (recorded as
 * the bare version) is replaced.
 *
 * @param {string} version - The release tag (`v1.2026.2`).
 * @param {string} variant - The jar variant (`pdf`).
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
 * @param {string} version - The release tag (`v1.2026.2`).
 * @param {string} variant - The jar variant (`pdf`).
 * @returns {string} The URL.
 */
export function jarUrl(version = PLANTUML_VERSION, variant = PLANTUML_VARIANT) {
  return `https://github.com/plantuml/plantuml/releases/download/${version}/plantuml-${variant}-${version.slice(1)}.jar`;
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
