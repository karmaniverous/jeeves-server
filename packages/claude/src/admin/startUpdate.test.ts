import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ADMIN,
  startNote,
  type TempAdmin,
  tempAdmin,
} from '../test/adminPlugin.js';
import type { AdminRun } from './run.js';

let admin: TempAdmin;
beforeEach(async () => {
  admin = await tempAdmin();
});
afterEach(() => admin.remove());

const start = (overrides: Partial<AdminRun>): Promise<string | null> =>
  startNote(admin, overrides);

/** An instance answering `/status` with this `claude.admin`. */
const serving = (served: unknown): Partial<AdminRun> => ({
  fetch: () =>
    Promise.resolve(
      Response.json({
        claude: {
          plugin: { name: 'jeeves-johngalt-id', version: '0.5.0+0' },
          admin: served,
        },
      }),
    ),
});

describe('the update check', () => {
  const installed = ADMIN.plugin.version;
  const same = { name: 'jeeves-admin', version: installed };

  /** The notes about the plugin's version alone. */
  const update = async (served: unknown): Promise<string | undefined> =>
    (await start(serving(served)))
      ?.split('\n\n')
      .find((note) => note.includes('serves another version'));

  it('names both versions and the Connect page', async () => {
    const note = await update({
      ...same,
      version: '0.14.0+99999999',
      tools: { version: '0.14.0', policyVersion: 1 },
    });
    expect(note).toContain(`(${installed} installed, 0.14.0+99999999 served)`);
    expect(note).toContain('(https://jeeves.johngalt.id/connect)');
    expect(note).not.toContain('fleet init');
  });

  it('names fleet init when the policy version went up', async () => {
    const note = await update({
      ...same,
      version: '0.14.0+99999999',
      tools: { version: '0.14.0', policyVersion: 2 },
    });
    expect(note).toContain('(version 2, against 1 now)');
    expect(note).toContain('`jeeves-tools fleet init`');
  });

  it.each([
    ['the same version', { ...same, tools: { version: '0.13.0' } }],
    ['no jeeves-admin', undefined],
    ['one it cannot read', { version: 1 }],
  ])('says nothing when the instance offers %s', async (_case, served) => {
    expect(await update(served)).toBeUndefined();
  });

  it("leaves the served version out when it can't read its own", async () => {
    await rm(join(admin.root, 'plugin', '.claude-plugin'), { recursive: true });
    const said = await start(
      serving({ ...same, version: '0.14.0+9', tools: { version: '0.14.0' } }),
    );
    expect(said).not.toContain('serves another version');
    // The check of jeeves-tools goes on without it.
    expect(said).toContain('npm install -g');
  });

  it('asks the instance for its status', async () => {
    const fetch = vi.fn(() => Promise.reject(new Error('offline')));
    await start({ fetch });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      'https://jeeves.johngalt.id/status',
      expect.anything(),
    );
  });
});
