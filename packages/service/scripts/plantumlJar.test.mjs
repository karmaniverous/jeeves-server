/**
 * #328: postinstall downloads a PlantUML jar that writes PDF: the stock jar
 * of the pinned (latest) release, which does since 1.2026.4; any other
 * installed jar, an older PDF build included, is replaced.
 */

import { describe, expect, it } from 'vitest';

import {
  jarMarker,
  jarUrl,
  needsDownload,
  PLANTUML_VERSION,
} from './plantumlJar.js';

describe('the PlantUML jar postinstall downloads (#328)', () => {
  it('is the stock release asset of the pinned version', () => {
    expect(jarUrl()).toBe(
      `https://github.com/plantuml/plantuml/releases/download/${PLANTUML_VERSION}/plantuml-${PLANTUML_VERSION.slice(1)}.jar`,
    );
    expect(jarUrl('v1.2026.10', 'stock')).toMatch(
      /\/v1\.2026\.10\/plantuml-1\.2026\.10\.jar$/,
    );
    expect(jarUrl('v1.2026.2', 'pdf')).toMatch(
      /\/v1\.2026\.2\/plantuml-pdf-1\.2026\.2\.jar$/,
    );
  });

  it('records the version and the variant', () => {
    expect(jarMarker()).toBe(`${PLANTUML_VERSION}-stock`);
  });

  it.each([
    ['no jar', false, `${PLANTUML_VERSION}-stock`, true],
    ['no marker', true, undefined, true],
    ['a jar recorded under the bare version', true, PLANTUML_VERSION, true],
    ['the older PDF jar', true, 'v1.2026.2-pdf', true],
    ['this jar', true, `${PLANTUML_VERSION}-stock\n`, false],
  ])('downloads with %s installed: %s', (_what, exists, marker, expected) => {
    expect(needsDownload(exists, marker)).toBe(expected);
  });
});
