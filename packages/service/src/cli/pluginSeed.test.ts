/**
 * The CLI's `-c, --config` key source (Decision 86): the plugin's seed in a server config file is its consumer slice's `key`, else `keys._plugin` (plain or as an object); blank or missing values give none; an unreadable or non-JSON file fails with one line naming it. The hint names every key source and never the key.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { PLUGIN_ID } from '../../../openclaw/src/constants.js';
import { keyHint, PLUGIN_CONSUMER_ID, pluginSeedIn } from './program.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-seed-'));
afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** A config file with this content. */
let n = 0;
const file = (content: unknown) => {
  const name = path.join(dir, `c${String((n += 1))}.json`);
  fs.writeFileSync(
    name,
    typeof content === 'string' ? content : JSON.stringify(content),
  );
  return name;
};

describe('PLUGIN_CONSUMER_ID', () => {
  // One id, two packages: the service can't import the plugin at runtime,
  // and core names no client (Decision 81), so this pins them together.
  it("is the plugin's own id, the slice jeeves install writes", () => {
    expect(PLUGIN_CONSUMER_ID).toBe(PLUGIN_ID);
  });
});

describe('pluginSeedIn', () => {
  it('takes the consumer slice key, then keys._plugin', () => {
    const slice = { consumers: { [PLUGIN_CONSUMER_ID]: { key: 'slice' } } };
    expect(pluginSeedIn(file({ ...slice, keys: { _plugin: 'p' } }))).toBe(
      'slice',
    );
    expect(pluginSeedIn(file({ keys: { _plugin: 'p' } }))).toBe('p');
    expect(pluginSeedIn(file({ keys: { _plugin: { key: 'o' } } }))).toBe('o');
    // A blank slice key falls back to keys._plugin.
    expect(
      pluginSeedIn(
        file({
          consumers: { [PLUGIN_CONSUMER_ID]: { key: '  ' } },
          keys: { _plugin: 'p' },
        }),
      ),
    ).toBe('p');
  });

  it('finds none in a config without a usable seed', () => {
    for (const content of [
      {},
      null,
      { keys: { other: 'x' } },
      { keys: { _plugin: '' } },
      { keys: { _plugin: { key: 7 } } },
      { consumers: { other: { key: 'x' } } },
    ])
      expect(pluginSeedIn(file(content))).toBeUndefined();
  });

  it('fails with one line for a file that is missing or not JSON', () => {
    expect(() => pluginSeedIn(path.join(dir, 'none.json'))).toThrow(
      /^cannot read the plugin's key from .*none\.json \(ENOENT/,
    );
    expect(() => pluginSeedIn(file('{ nope'))).toThrow(
      /^cannot read the plugin's key from /,
    );
  });
});

describe('keyHint', () => {
  it('names every key source, for a missing and for a refused key', () => {
    for (const sent of [false, true]) {
      const hint = keyHint(sent);
      expect(hint).toContain('--key <key>');
      expect(hint).toContain('JEEVES_SERVER_KEY');
      expect(hint).toContain('-c, --config');
    }
    expect(keyHint(false)).toMatch(/requires an admin key/);
    expect(keyHint(true)).toMatch(/refused the key/);
  });
});
