/**
 * The app sizes the one diagram render pool at startup from `diagrams.render.maxConcurrent` (row T27c: read at startup, like the MCP settings). Runs on the wire harness's app (`registerServerApp`).
 */

import { afterAll, describe, expect, it, vi } from 'vitest';

const configureRenderPool = vi.hoisted(() => vi.fn());
vi.mock('./services/renderPool.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  configureRenderPool,
}));

const { startWireApp } = await import('./test/wire/wireApp.js');
const { getConfig } = await import('./config/index.js');

const wire = await startWireApp();
// Copied now: the config clears mock calls before each test.
const startupCalls = [...configureRenderPool.mock.calls];
afterAll(async () => {
  await wire.close();
});

describe('registerServerApp', () => {
  it('sizes the render pool once, from the config loaded at startup', () => {
    expect(startupCalls).toEqual([[getConfig().diagrams.render.maxConcurrent]]);
    expect(getConfig().diagrams.render.maxConcurrent).toBe(4);
  });
});
