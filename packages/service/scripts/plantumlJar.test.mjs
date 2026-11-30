/**
 * #328: postinstall downloads PlantUML's PDF-enabled jar, and replaces a
 * stock jar of the same version.
 */

import { describe, expect, it } from 'vitest';

import {
  jarMarker,
  jarUrl,
  needsDownload,
  PLANTUML_VERSION,
} from './plantumlJar.js';

describe('the PlantUML jar postinstall downloads (#328)', () => {
  it('is the PDF-enabled release asset of the pinned version', () => {
    expect(jarUrl()).toBe(
      `https://github.com/plantuml/plantuml/releases/download/${PLANTUML_VERSION}/plantuml-pdf-${PLANTUML_VERSION.slice(1)}.jar`,
    );
    expect(jarUrl('v1.2026.2', 'pdf')).toMatch(
      /\/v1\.2026\.2\/plantuml-pdf-1\.2026\.2\.jar$/,
    );
  });

  it('records the version and the variant', () => {
    expect(jarMarker()).toBe(`${PLANTUML_VERSION}-pdf`);
  });

  it.each([
    ['no jar', false, `${PLANTUML_VERSION}-pdf`, true],
    ['no marker', true, undefined, true],
    ['the stock jar of the same version', true, PLANTUML_VERSION, true],
    ['an older PDF jar', true, 'v1.2025.1-pdf', true],
    ['this PDF jar', true, `${PLANTUML_VERSION}-pdf\n`, false],
  ])('downloads with %s installed: %s', (_what, exists, marker, expected) => {
    expect(needsDownload(exists, marker)).toBe(expected);
  });
});
