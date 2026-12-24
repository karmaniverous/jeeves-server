// @vitest-environment node
/**
 * Every {@link WIRE_DEPARTURES} key (the departing scenario's name) is named
 * in the migration guide of each release that changed its reply
 * (`guides/migrating-to-<release>.md`, its `guides`), so operators can find
 * why a reply changed from the `wire-baseline.json` recorded from 3.21.0,
 * the 3.22 branch base. The 3.22 guide must also say so while nothing
 * departs.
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

describe('migrating-to-3.22 guide', () => {
  it('says None only while no reply departs', () => {
    expect(guideOf('3.22').includes('## Changed replies\n\nNone.')).toBe(
      Object.keys(WIRE_DEPARTURES).length === 0,
    );
  });
});
