// @vitest-environment node
/**
 * Every {@link WIRE_DEPARTURES} key (the departing scenario's name) is named
 * in `guides/migrating-to-3.18.md`, so operators can find why a reply
 * changed from the `wire-baseline.json` recorded from the 3.18 branch base.
 * The guide must also say so when no recorded reply departs, and describe
 * the replies that change without a recorded scenario (Decision 118).
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { WIRE_DEPARTURES } from './departures.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const guide = readFileSync(
  path.resolve(here, '..', '..', '..', 'guides', 'migrating-to-3.18.md'),
  'utf8',
);

describe('migrating-to-3.18 guide', () => {
  it('names every wire departure as its bold key', () => {
    // The key as the guide writes it, not the word anywhere: a common
    // name such as `status` would otherwise pass without its entry.
    const missing = Object.keys(WIRE_DEPARTURES).filter(
      (name) => !guide.includes(`**\`${name}\`**`),
    );
    expect(missing).toEqual([]);
  });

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
