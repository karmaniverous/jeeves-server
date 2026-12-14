/**
 * `startClaude`: the service starts with what start prepared, is held for the routes, and regenerates on each config reload.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { RuntimeConfig } from '../../config/types.js';

const listeners: ((config: RuntimeConfig) => void)[] = [];
vi.mock('../../config/index.js', () => ({
  onConfigReload: (listener: (config: RuntimeConfig) => void) => {
    listeners.push(listener);
    return () => undefined;
  },
}));
vi.mock('./prepare.js', () => ({
  prepare: () =>
    Promise.resolve({
      refusal: { reason: 'missing', message: 'not installed' },
    }),
}));

const { claudePlugin, setClaudePlugin } = await import('./claudePlugin.js');
const { startClaude } = await import('./start.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-start-'));
afterEach(() => {
  setClaudePlugin(undefined);
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('startClaude', () => {
  it('starts the service, holds it, and regenerates on reload', async () => {
    const warned: string[] = [];
    const config = {
      eventQueuePath: path.join(dir, 'event-queue.jsonl'),
    } as RuntimeConfig;
    await startClaude(config, {
      info() {},
      warn: (m) => warned.push(m),
    });
    const plugin = claudePlugin();
    expect(plugin?.lastError()?.code).toBe('missing');
    expect(warned).toEqual([
      'Claude plugin not generated (missing): not installed',
    ]);
    expect(listeners).toHaveLength(1);
    const regenerate = vi.spyOn(
      plugin as NonNullable<typeof plugin>,
      'regenerate',
    );
    listeners[0](config);
    expect(regenerate).toHaveBeenCalledWith(config);
  });
});
