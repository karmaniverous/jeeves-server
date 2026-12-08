// @vitest-environment node
/**
 * Every {@link WIRE_DEPARTURES} key (the departing scenario's name) is named
 * in the migration guide of each release that changed its reply
 * (`guides/migrating-to-<release>.md`, its `guides`), so operators can find
 * why a reply changed from the `wire-baseline.json` recorded from the 3.18
 * branch base. The 3.18 guide must also describe the replies that change
 * without a recorded scenario (Decision 118).
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { WIRE_DEPARTURES } from './departures.js';
import type { MigrationGuide } from './departuresCommon.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/** A release's migration guide. */
const guideOf = (release: MigrationGuide): string =>
  readFileSync(
    path.resolve(
      here,
      '..',
      '..',
      '..',
      'guides',
      `migrating-to-${release}.md`,
    ),
    'utf8',
  );

describe('migration guides', () => {
  it('name every wire departure as its bold key, in each guide it lists', () => {
    // The key as the guide writes it, not the word anywhere: a common
    // name such as `status` would otherwise pass without its entry.
    const missing = Object.entries(WIRE_DEPARTURES).flatMap(
      ([name, departure]) =>
        (departure?.guides ?? [])
          .filter((release) => !guideOf(release).includes(`**\`${name}\`**`))
          .map((release) => `${release}: ${name}`),
    );
    expect(missing).toEqual([]);
  });

  it('give every departure a guide', () => {
    const unguided = Object.entries(WIRE_DEPARTURES)
      .filter(([, departure]) => !departure?.guides.length)
      .map(([name]) => name);
    expect(unguided).toEqual([]);
  });
});

describe('migrating-to-3.18 guide', () => {
  const guide = guideOf('3.18');

  it('says None only while no reply changes at all', () => {
    // Decision 118 changes replies no scenario records, so the section is
    // never just "None." in 3.18.
    expect(guide.includes('## Changed replies\n\nNone.')).toBe(false);
  });

  it('describes the replies Decision 118 changes, which no scenario records', () => {
    const section = guide.slice(guide.indexOf('## Changed replies'));
    for (const reply of [
      '### Temporary files are unreachable',
      '`404 SERVER_NOT_FOUND`',
      '`400 SERVER_INVALID_REQUEST`',
    ])
      expect(section).toContain(reply);
  });
});
