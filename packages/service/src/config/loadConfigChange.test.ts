/**
 * What the log is told of a changed config file, whoever changed it: loaded, waiting for a restart, or refused with the reason.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { clearConfig, configLoadError, initConfig } from './index.js';
import { VALID_CONFIG } from './loadConfig.testHelpers.js';
import { loadConfigChange } from './loadConfigChange.js';

const LOADED = 'The config file changed and was loaded.';

let dir: string;
let file: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'config-change-'));
  file = path.join(dir, 'config.json');
  fs.writeFileSync(file, JSON.stringify(VALID_CONFIG));
  initConfig(file);
});

afterEach(() => {
  clearConfig();
  fs.rmSync(dir, { recursive: true, force: true });
});

it.each([
  ['a change in effect', { maxZipSizeMb: 7 }, [LOADED], []],
  [
    'a change that waits',
    { port: 1, logging: { level: 'debug' } },
    [LOADED],
    ['Settings that wait for a restart: port, logging.level'],
  ],
])('reports %s', (_what, patch, infos, warnings) => {
  const logger = { info: vi.fn(), warn: vi.fn() };
  fs.writeFileSync(file, JSON.stringify({ ...VALID_CONFIG, ...patch }));
  expect(loadConfigChange(logger)).toBeUndefined();
  expect(logger.info.mock.calls.flat()).toEqual(infos);
  expect(logger.warn.mock.calls.flat()).toEqual(warnings);
});

it("reports one that can't be loaded, and answers why", () => {
  const logger = { info: vi.fn(), warn: vi.fn() };
  fs.writeFileSync(file, '[]');
  expect(loadConfigChange(logger)).toBe(configLoadError());
  expect(logger.info).not.toHaveBeenCalled();
  expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
    "The config file changed but can't be loaded, so the running settings stay: Not a JSON object",
  );
});
