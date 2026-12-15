import { afterEach, describe, expect, it } from 'vitest';

import {
  INSTANCE,
  type TempPlugin,
  tempPlugin,
  VERSION,
} from '../test/hookPlugin.js';
import { readInstance, readPluginVersion } from './instance.js';

let plugin: TempPlugin | undefined;
afterEach(async () => {
  await plugin?.remove();
  plugin = undefined;
});

describe('readInstance', () => {
  it('reads the instance file beside the scripts', async () => {
    plugin = await tempPlugin();
    expect(await readInstance(plugin.hooksDir)).toEqual(INSTANCE);
  });

  it.each([
    ['missing', null],
    ['of an unknown version', { ...INSTANCE, v: 2 }],
    ['not an object', 'text'],
  ])('reads one %s as null', async (_, instance) => {
    plugin = await tempPlugin({ instance });
    expect(await readInstance(plugin.hooksDir)).toBeNull();
  });
});

describe('readPluginVersion', () => {
  it("reads the plugin's own manifest", async () => {
    plugin = await tempPlugin();
    expect(await readPluginVersion(plugin.hooksDir)).toBe(VERSION);
  });

  it.each([
    ['missing', null],
    ['without a version', { name: 'x' }],
    ['with an empty version', { version: '' }],
    ['with a version that is not a string', { version: 1 }],
    ['not an object', 7],
  ])('reads one %s as null', async (_, manifest) => {
    plugin = await tempPlugin({ manifest });
    expect(await readPluginVersion(plugin.hooksDir)).toBeNull();
  });
});
