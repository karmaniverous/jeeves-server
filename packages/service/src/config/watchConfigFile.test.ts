/**
 * The watch on the config file (issue #402), on real files: a change made by hand is loaded without a restart, in place or by a rename; one that can't be loaded leaves the running settings and is reported; the server's own writes are not loaded twice; and it stops.
 */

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
  resetConfig,
} from './index.js';
import { VALID_CONFIG } from './loadConfig.testHelpers.js';
import { watchConfigFile } from './watchConfigFile.js';

const FAST = { intervalMs: 20, settleMs: 20 };

const logger = { info: vi.fn(), warn: vi.fn() };
let dir: string;
let file: string;
let stop: () => void;

const text = (patch: object) => JSON.stringify({ ...VALID_CONFIG, ...patch });

/** Several looks at the file, each long enough to load a change. */
const looks = () => new Promise((resolve) => setTimeout(resolve, 300));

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

it('loads a change made in place: event routes, raw and claude', async () => {
  stop = watchConfigFile(logger, FAST);
  fs.writeFileSync(
    file,
    text({
      events: { made: { schema: { type: 'object' }, cmd: 'true' } },
      raw: { trustedPaths: ['/j/**'] },
      claude: { description: 'By hand' },
    }),
  );
  await waitFor(() => {
    expect(Object.keys(getConfig().events)).toEqual(['made']);
  });
  expect(getConfig().raw?.trustedPaths).toEqual(['/j/**']);
  expect(getConfig().claude?.description).toBe('By hand');
  expect(logger.info).toHaveBeenCalledWith(
    'The config file changed and was loaded.',
  );
  expect(logger.warn).not.toHaveBeenCalled();
});

it('loads a file renamed over it, and says what waits for a restart', async () => {
  stop = watchConfigFile(logger, FAST);
  fs.writeFileSync(`${file}.new`, text({ port: 1 }));
  fs.renameSync(`${file}.new`, file);
  await waitFor(() => {
    expect(logger.warn).toHaveBeenCalledWith(
      'Settings that wait for a restart: port',
    );
  });
  expect(getConfig().port).toBe(1);
});

it('keeps the running settings for a file it cannot load, then loads the repair', async () => {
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
});

it('loads a change made between the start and the watch', async () => {
  fs.writeFileSync(file, text({ maxZipSizeMb: 7 }));
  stop = watchConfigFile(logger, FAST);
  await waitFor(() => {
    expect(getConfig().maxZipSizeMb).toBe(7);
  });
});

it('looks again at a file another program holds, until it can be read', async () => {
  stop = watchConfigFile(logger, FAST);
  const read = vi.spyOn(fs, 'readFileSync').mockImplementation(() => {
    throw Object.assign(new Error('busy'), { code: 'EBUSY' });
  });
  try {
    fs.writeFileSync(file, text({ maxZipSizeMb: 7 }));
    await waitFor(() => {
      expect(configLoadError()?.message).toBe(
        'The config file could not be read (EBUSY)',
      );
    });
    await looks();
  } finally {
    read.mockRestore();
  }
  // Nothing about the file changes when it is let go.
  await waitFor(() => {
    expect(getConfig().maxZipSizeMb).toBe(7);
  });
  expect(configLoadError()).toBeUndefined();
  expect(logger.warn).toHaveBeenCalledOnce();
});

it('waits for a file made again to be still before it loads it', async () => {
  const timing = { intervalMs: 20, settleMs: 400 };
  stop = watchConfigFile(logger, timing);
  fs.rmSync(file);
  await waitFor(() => {
    expect(configLoadError()?.message).toBe('The config file is missing');
  });
  const whole = text({ maxZipSizeMb: 7 });
  fs.writeFileSync(file, whole.slice(0, 20));
  await new Promise((resolve) => setTimeout(resolve, 100));
  fs.writeFileSync(file, whole);
  await waitFor(() => {
    expect(getConfig().maxZipSizeMb).toBe(7);
  });
  // Only that it was missing: the half was never loaded.
  expect(logger.warn).toHaveBeenCalledOnce();
});

it("doesn't load the server's own write again", async () => {
  stop = watchConfigFile(logger, FAST);
  const reloads = vi.fn();
  const forget = onConfigReload(reloads);
  fs.writeFileSync(file, text({ maxZipSizeMb: 7 }));
  resetConfig();
  await looks();
  forget();
  expect(reloads).toHaveBeenCalledOnce();
  expect(logger.info).not.toHaveBeenCalled();
});

it("reports a reload listener's failure instead of ending the process", async () => {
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
});

it('stops', async () => {
  watchConfigFile(logger, FAST)();
  fs.writeFileSync(file, text({ maxZipSizeMb: 7 }));
  await looks();
  expect(getConfig().maxZipSizeMb).toBe(100);
});
