/**
 * Tests for `pathExports` where only the watcher can say whether a file exports: with `requireWatcher` a watcher that can't be reached is an error, not "no exports".
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, expect, it, vi } from 'vitest';

const renderViaWatcher = vi.hoisted(() => vi.fn());
vi.mock('./watcherRender.js', () => ({ renderViaWatcher }));

const { pathExports } = await import('./pathExports.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'path-exports-'));
const file = path.join(dir, 'x.json');
fs.writeFileSync(file, '{}');

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

it('says no exports while the watcher is away, unless told that it must know', async () => {
  renderViaWatcher.mockResolvedValue({
    status: 'unreachable',
    error: new Error('down'),
  });
  await expect(pathExports(file)).resolves.toBeNull();
  await expect(
    pathExports(file, { requireWatcher: true }),
  ).rejects.toMatchObject({ code: 'SERVER_WATCHER_UNAVAILABLE' });
});
