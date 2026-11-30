// @vitest-environment node
/**
 * Every {@link WIRE_DEPARTURES} key (the departing scenario's name) is named
 * in `guides/migrating-to-3.17.md`, so operators can find why a reply
 * changed from the `wire-baseline.json` recorded in T1.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { WIRE_DEPARTURES } from './departures.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const guide = readFileSync(
  path.resolve(here, '..', '..', '..', 'guides', 'migrating-to-3.17.md'),
  'utf8',
);

describe('migrating-to-3.17 guide', () => {
  it('names every wire departure as its bold key', () => {
    // The key as the guide writes it, not the word anywhere: a common
    // name such as `status` would otherwise pass without its entry.
    const missing = Object.keys(WIRE_DEPARTURES).filter(
      (name) => !guide.includes(`**\`${name}\`**`),
    );
    expect(missing).toEqual([]);
  });
});
