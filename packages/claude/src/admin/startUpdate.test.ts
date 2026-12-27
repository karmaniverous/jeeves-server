import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ADMIN,
  startNote,
  type TempAdmin,
  tempAdmin,
} from '../test/adminPlugin.js';
import { filled } from '../test/filled.js';
import type { AdminRun } from './run.js';
import { ADMIN_TEMPLATES } from './text.js';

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

  const newer = '0.14.0+99999999';

  /** What the hook adds when the instance offers this. */
  const added = async (served: unknown): Promise<string | undefined> => {
    const alone = await start({});
    const said = await start(serving(served));
    expect(said?.startsWith(alone ?? '-')).toBe(true);
    return said?.slice(alone?.length).trim();
  };
  const update = filled(ADMIN_TEMPLATES.update, {
    name: 'Jeeves (jeeves.johngalt.id)',
    installed,
    served: newer,
    url: 'https://jeeves.johngalt.id',
  });

  it('names both versions and the instance', async () => {
    const tools = { version: '0.14.0', policyVersion: 1 };
    expect(await added({ ...same, version: newer, tools })).toBe(update);
  });

  it('names both policy versions when that version went up', async () => {
    const tools = { version: '0.14.0', policyVersion: 2 };
    expect(await added({ ...same, version: newer, tools })).toBe(
      `${update} ${filled(ADMIN_TEMPLATES.updatePolicy, { served: '2', installed: '1' })}`,
    );
  });

  it.each([
    ['the same version', { ...same, tools: { version: '0.13.0' } }],
    ['no jeeves-admin', undefined],
    ['one it cannot read', { version: 1 }],
  ])('says nothing when the instance offers %s', async (_case, served) => {
    expect(await added(served)).toBe('');
  });

  it("says nothing when it can't read its own version", async () => {
    await rm(join(admin.root, 'plugin', '.claude-plugin'), { recursive: true });
    const tools = { version: '0.14.0' };
    expect(await added({ ...same, version: newer, tools })).toBe('');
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
