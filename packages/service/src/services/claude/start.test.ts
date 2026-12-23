/**
 * `startClaude`: the reload listener is registered before start, a reload during start is caught up once start finishes, the service is held for the routes, and each later reload regenerates.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { RuntimeConfig } from '../../config/types.js';
import type { ClaudePlugin } from './claudePlugin.js';

const listeners: ((config: RuntimeConfig) => void)[] = [];
vi.mock('../../config/index.js', () => ({
  onConfigReload: (listener: (config: RuntimeConfig) => void) => {
    listeners.push(listener);
    return () => undefined;
  },
}));

/** What happens while start reads its inputs (a reload, or nothing). */
let duringPrepare: () => void = () => undefined;
vi.mock('./prepare.js', () => ({
  prepare: () => {
    duringPrepare();
    return Promise.resolve({ refusal: { reason: 'missing', message: 'x' } });
  },
}));

const regenerate = vi.fn<(config: RuntimeConfig) => Promise<void>>(() =>
  Promise.resolve(),
);
const fake = { regenerate } as unknown as ClaudePlugin;
const started: RuntimeConfig[] = [];
vi.mock('./claudePlugin.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  startClaudePlugin: (options: { config: RuntimeConfig }) => {
    started.push(options.config);
    return Promise.resolve(fake);
  },
}));

const { claudePlugin, setClaudePlugin } = await import('./claudePlugin.js');
const { startClaude } = await import('./start.js');

const logger = { info: () => undefined, warn: () => undefined };
const AT_START = { port: 1 } as RuntimeConfig;
const RELOADED = { port: 2 } as RuntimeConfig;

afterEach(() => {
  setClaudePlugin(undefined);
  listeners.length = 0;
  started.length = 0;
  regenerate.mockClear();
  duringPrepare = () => undefined;
});

describe('startClaude', () => {
  it('starts with the config at start, holds the service and regenerates on reload', async () => {
    await startClaude(AT_START, logger);
    expect(started).toEqual([AT_START]);
    expect(claudePlugin()).toBe(fake);
    expect(regenerate).not.toHaveBeenCalled();
    expect(listeners).toHaveLength(1);
    listeners[0](RELOADED);
    expect(regenerate).toHaveBeenCalledWith(RELOADED);
  });

  it('catches up a reload that came during start', async () => {
    duringPrepare = () => {
      listeners[0](RELOADED);
    };
    await startClaude(AT_START, logger);
    expect(regenerate).toHaveBeenCalledExactlyOnceWith(RELOADED);
  });
});
