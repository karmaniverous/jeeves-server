/**
 * The running config when its file changes: a file that can't be loaded leaves the running config in place and says why until one loads, the server knows its own last text from somebody else's, and the settings read only at start are named while they differ from the start's.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearConfig,
  configFileChanged,
  configLoadError,
  getConfig,
  initConfig,
  onConfigReload,
  pendingRestartSettings,
  reloadConfig,
  resetConfig,
} from './index.js';
import { VALID_CONFIG } from './loadConfig.testHelpers.js';

let dir: string;
let file: string;

/** Write the file: a patch over the valid config, or a text as it is. */
const write = (content: object | string): void => {
  fs.writeFileSync(
    file,
    typeof content === 'string'
      ? content
      : JSON.stringify({ ...VALID_CONFIG, ...content }),
  );
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'config-reload-'));
  file = path.join(dir, 'config.json');
  write({});
  initConfig(file);
});

afterEach(() => {
  clearConfig();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('reloadConfig', () => {
  it('loads a valid file and tells the listeners', () => {
    const heard = vi.fn();
    const stop = onConfigReload(heard);
    write({ maxZipSizeMb: 7 });
    expect(reloadConfig()).toBeUndefined();
    stop();
    expect(getConfig().maxZipSizeMb).toBe(7);
    expect(heard).toHaveBeenCalledExactlyOnceWith(getConfig());
  });

  it.each([
    ['invalid', { port: 'x' }, /^Invalid configuration:\n {2}- port: /],
    ['not JSON', '{ "port": ', /^Not valid JSON: /],
    ['not an object', '[]', /^Not a JSON object$/],
  ])(
    'keeps the running config when the file is %s, and says why until one loads',
    (_what, content, message) => {
      const before = getConfig();
      const heard = vi.fn();
      const stop = onConfigReload(heard);
      write(content);
      expect(reloadConfig()).toBeInstanceOf(Error);
      expect(getConfig()).toBe(before);
      expect(heard).not.toHaveBeenCalled();
      expect(configLoadError()?.message).toMatch(message);
      expect(configLoadError()?.message).not.toContain(dir);
      write({});
      expect(reloadConfig()).toBeUndefined();
      stop();
      expect(configLoadError()).toBeUndefined();
    },
  );

  it('says a missing file is missing', () => {
    fs.rmSync(file);
    expect(reloadConfig()).toBeInstanceOf(Error);
    expect(configLoadError()?.message).toBe('The config file is missing');
  });

  it("throws a listener's own failure: the file did load", () => {
    const stop = onConfigReload(() => {
      throw new Error('listener failed');
    });
    try {
      expect(() => reloadConfig()).toThrow('listener failed');
      expect(configLoadError()).toBeUndefined();
    } finally {
      stop();
    }
  });
});

it('resetConfig records the failure it throws', () => {
  write('[]');
  expect(() => {
    resetConfig();
  }).toThrow(`Config file ${file} is not a JSON object`);
  expect(configLoadError()?.message).toBe('Not a JSON object');
});

it('configFileChanged is true until the text was tried, good or bad', () => {
  expect(configFileChanged()).toBe(false);
  write({ port: 'x' });
  expect(configFileChanged()).toBe(true);
  reloadConfig();
  expect(configFileChanged()).toBe(false);
  fs.rmSync(file);
  expect(configFileChanged()).toBe(true);
  reloadConfig();
  expect(configFileChanged()).toBe(false);
});

it('pendingRestartSettings compares with the start, not with the last load', () => {
  write({ port: 1 });
  reloadConfig();
  expect(pendingRestartSettings()).toEqual(['port']);
  write({ port: 1, maxZipSizeMb: 7 });
  reloadConfig();
  expect(pendingRestartSettings()).toEqual(['port']);
  write({});
  reloadConfig();
  expect(pendingRestartSettings()).toEqual([]);
});
