import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { waitFor } from '../testing/waitFor.js';
import {
  clearConfig,
  configLoadError,
  getConfig,
  initConfig,
  onConfigReload,
} from './index.js';
import { VALID_CONFIG } from './loadConfig.testHelpers.js';
import { watchConfigFile } from './watchConfigFile.js';

const FAST = { intervalMs: 20, settleMs: 20 };

const logger = { info: vi.fn(), warn: vi.fn() };
let dir: string;
let file: string;
let stop: () => void;

const text = (patch: object) => JSON.stringify({ ...VALID_CONFIG, ...patch });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'config-watch-'));
  file = path.join(dir, 'config.json');
  fs.writeFileSync(file, text({}));
  initConfig(file);
  stop = () => undefined;
  vi.clearAllMocks();
});

afterEach(() => {
  stop();
  clearConfig();
  fs.rmSync(dir, { recursive: true, force: true });
});

it(
  'keeps the running settings for a file it cannot load, then loads the repair',
  {
    meta: {
      harm: 'outage',
      catches: 'A typing error in the config file stops the running server.',
    },
  },
  async () => {
    stop = watchConfigFile(logger, FAST);
    fs.writeFileSync(file, '{ "port": ');
    await waitFor(() => {
      expect(configLoadError()).toBeDefined();
    });
    expect(getConfig().port).toBe(VALID_CONFIG.port);
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('Not valid JSON: Unexpected end of JSON input'),
    );
    fs.writeFileSync(file, text({ maxZipSizeMb: 7 }));
    await waitFor(() => {
      expect(getConfig().maxZipSizeMb).toBe(7);
    });
    expect(configLoadError()).toBeUndefined();
  },
);

it(
  "reports a reload listener's failure instead of ending the process",
  {
    meta: {
      harm: 'outage',
      catches: 'A failure while the config is loaded again ends the server.',
    },
  },
  async () => {
    stop = watchConfigFile(logger, FAST);
    const forget = onConfigReload(() => {
      throw new Error('listener failed');
    });
    fs.writeFileSync(file, text({ maxZipSizeMb: 7 }));
    await waitFor(() => {
      expect(logger.warn).toHaveBeenCalledWith(
        'Config reload failed: listener failed',
      );
    });
    forget();
  },
);
